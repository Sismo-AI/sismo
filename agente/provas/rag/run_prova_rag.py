import argparse
import json
import sys
import time
import uuid
from pathlib import Path
from typing import Any

import boto3
from botocore.exceptions import ClientError

DIRETORIO_PAGINAS = Path(__file__).resolve().parent
MODELO_EMBEDDING_PADRAO = "amazon.titan-embed-text-v2:0"
DIMENSAO_EMBEDDING = 1024
ARQUIVOS_PROVA = (
    "pagina-03.md",
    "pagina-03.md.metadata.json",
    "pagina-08.md",
    "pagina-08.md.metadata.json",
    "pagina-12.md",
    "pagina-12.md.metadata.json",
)
CONSULTAS_ESPERADAS = (
    (
        "Qual é o limite normal de vibração em mm/s RMS da Zona C e Zona D na ISO 20816-3 para o motor M-204?",
        3,
    ),
    (
        "O que fazer quando há parafuso de fixação da base solto em 1x RPM ou pico na rampa do inversor?",
        8,
    ),
    (
        "Qual kit de rolamento homologado deve ser usado em fadiga BPFO ou BPFI com picos acima de 1 kHz?",
        12,
    ),
)


def create_sessao(perfil: str, regiao: str) -> boto3.Session:
    return boto3.Session(profile_name=perfil, region_name=regiao)


def create_politica_confianca(conta_id: str, regiao: str) -> str:
    documento = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": "bedrock.amazonaws.com"},
                "Action": "sts:AssumeRole",
                "Condition": {
                    "StringEquals": {"aws:SourceAccount": conta_id},
                    "ArnLike": {"aws:SourceArn": f"arn:aws:bedrock:{regiao}:{conta_id}:knowledge-base/*"},
                },
            }
        ],
    }
    return json.dumps(documento)


def create_politica_permissoes(
    regiao: str,
    bucket_origem: str,
    indice_arn: str,
    modelo_embedding: str,
) -> str:
    documento = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "InvokeEmbeddingModel",
                "Effect": "Allow",
                "Action": "bedrock:InvokeModel",
                "Resource": f"arn:aws:bedrock:{regiao}::foundation-model/{modelo_embedding}",
            },
            {
                "Sid": "ListManualBucket",
                "Effect": "Allow",
                "Action": "s3:ListBucket",
                "Resource": f"arn:aws:s3:::{bucket_origem}",
            },
            {
                "Sid": "GetManualObjects",
                "Effect": "Allow",
                "Action": "s3:GetObject",
                "Resource": f"arn:aws:s3:::{bucket_origem}/*",
            },
            {
                "Sid": "UseS3VectorsIndex",
                "Effect": "Allow",
                "Action": [
                    "s3vectors:PutVectors",
                    "s3vectors:GetVectors",
                    "s3vectors:DeleteVectors",
                    "s3vectors:QueryVectors",
                    "s3vectors:ListVectors",
                    "s3vectors:GetIndex",
                ],
                "Resource": indice_arn,
            },
        ],
    }
    return json.dumps(documento)


def write_estado(caminho: Path, estado: dict[str, str]) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(estado, indent=2), encoding="utf-8")


def read_estado(caminho: Path) -> dict[str, str]:
    dados: Any = json.loads(caminho.read_text(encoding="utf-8"))
    if not isinstance(dados, dict):
        raise TypeError("Arquivo de estado inválido.")
    return {str(k): str(v) for k, v in dados.items()}


def wait_role_propagacao(
    bedrock_agent: Any,
    nome_kb: str,
    role_arn: str,
    modelo_arn: str,
    vetor_bucket_arn: str,
    indice_arn: str,
) -> dict[str, Any]:
    ultimo_erro: Exception | None = None
    for tentativa in range(6):
        try:
            resposta = bedrock_agent.create_knowledge_base(
                name=nome_kb,
                description="Prova temporaria de paginacao do manual M-204",
                roleArn=role_arn,
                knowledgeBaseConfiguration={
                    "type": "VECTOR",
                    "vectorKnowledgeBaseConfiguration": {
                        "embeddingModelArn": modelo_arn,
                    },
                },
                storageConfiguration={
                    "type": "S3_VECTORS",
                    "s3VectorsConfiguration": {
                        "vectorBucketArn": vetor_bucket_arn,
                        "indexArn": indice_arn,
                    },
                },
            )
            return dict(resposta["knowledgeBase"])
        except ClientError as erro:
            codigo = erro.response.get("Error", {}).get("Code", "")
            mensagem = str(erro.response.get("Error", {}).get("Message", ""))
            ultimo_erro = erro
            if codigo == "ValidationException" and (
                "unable to assume" in mensagem.lower() or "role" in mensagem.lower()
            ):
                print(f"Aguardando propagação da role IAM (tentativa {tentativa + 1}/6)...")
                time.sleep(10)
                continue
            raise
    if ultimo_erro is not None:
        raise ultimo_erro
    raise RuntimeError("Falha ao criar Knowledge Base temporária.")


def run_criar(sessao: boto3.Session, regiao: str, caminho_estado: Path) -> None:
    sufixo = uuid.uuid4().hex[:8]
    bucket_origem = f"sismo-prova-rag-src-{sufixo}"
    bucket_vetores = f"sismo-prova-rag-vec-{sufixo}"
    nome_indice = f"manual-m204-{sufixo}"
    nome_role = f"sismo-prova-rag-kb-{sufixo}"
    nome_politica = f"sismo-prova-rag-policy-{sufixo}"
    nome_kb = f"sismo-prova-rag-{sufixo}"
    nome_fonte = f"manual-m204-s3-{sufixo}"

    sts = sessao.client("sts")
    conta_id = str(sts.get_caller_identity()["Account"])
    s3 = sessao.client("s3")
    s3vectors = sessao.client("s3vectors")
    iam = sessao.client("iam")
    bedrock_agent = sessao.client("bedrock-agent")

    estado: dict[str, str] = {
        "regiao": regiao,
        "bucket_origem": bucket_origem,
        "bucket_vetores": bucket_vetores,
        "nome_indice": nome_indice,
        "nome_role": nome_role,
        "nome_politica": nome_politica,
        "nome_kb": nome_kb,
    }
    write_estado(caminho_estado, estado)

    if regiao == "us-east-1":
        s3.create_bucket(Bucket=bucket_origem)
    else:
        s3.create_bucket(
            Bucket=bucket_origem,
            CreateBucketConfiguration={"LocationConstraint": regiao},
        )
    s3.put_public_access_block(
        Bucket=bucket_origem,
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": True,
            "IgnorePublicAcls": True,
            "BlockPublicPolicy": True,
            "RestrictPublicBuckets": True,
        },
    )
    print("Bucket S3 de origem criado.")

    for nome_arquivo in ARQUIVOS_PROVA:
        caminho_arquivo = DIRETORIO_PAGINAS / nome_arquivo
        s3.upload_file(str(caminho_arquivo), bucket_origem, f"manual/{nome_arquivo}")
    print("Seis arquivos (3 páginas + 3 metadata.json) enviados ao S3.")

    s3vectors.create_vector_bucket(vectorBucketName=bucket_vetores)
    bucket_info = s3vectors.get_vector_bucket(vectorBucketName=bucket_vetores)
    vetor_bucket_arn = str(bucket_info["vectorBucket"]["vectorBucketArn"])
    estado["vetor_bucket_arn"] = vetor_bucket_arn
    write_estado(caminho_estado, estado)
    print("Bucket S3 Vectors criado.")

    s3vectors.create_index(
        vectorBucketName=bucket_vetores,
        indexName=nome_indice,
        dataType="float32",
        dimension=DIMENSAO_EMBEDDING,
        distanceMetric="cosine",
        metadataConfiguration={
            "nonFilterableMetadataKeys": [
                "AMAZON_BEDROCK_TEXT",
                "AMAZON_BEDROCK_METADATA",
            ]
        },
    )
    indice_info = s3vectors.get_index(vectorBucketName=bucket_vetores, indexName=nome_indice)
    indice_arn = str(indice_info["index"]["indexArn"])
    estado["indice_arn"] = indice_arn
    write_estado(caminho_estado, estado)
    print("Índice S3 Vectors criado (dim=1024, cosine, metadata não filtrável configurada).")

    role_resp = iam.create_role(
        RoleName=nome_role,
        AssumeRolePolicyDocument=create_politica_confianca(conta_id, regiao),
        Description="Role temporaria de menor privilegio para prova RAG #32",
    )
    role_arn = str(role_resp["Role"]["Arn"])
    estado["role_arn"] = role_arn
    write_estado(caminho_estado, estado)

    iam.put_role_policy(
        RoleName=nome_role,
        PolicyName=nome_politica,
        PolicyDocument=create_politica_permissoes(regiao, bucket_origem, indice_arn, MODELO_EMBEDDING_PADRAO),
    )
    print("Role IAM temporária de menor privilégio criada.")

    modelo_arn = f"arn:aws:bedrock:{regiao}::foundation-model/{MODELO_EMBEDDING_PADRAO}"
    kb = wait_role_propagacao(
        bedrock_agent,
        nome_kb,
        role_arn,
        modelo_arn,
        vetor_bucket_arn,
        indice_arn,
    )
    kb_id = str(kb["knowledgeBaseId"])
    estado["kb_id"] = kb_id
    write_estado(caminho_estado, estado)
    print("Knowledge Base criada (ID ocultado da saída).")

    for _ in range(18):
        status_kb = str(bedrock_agent.get_knowledge_base(knowledgeBaseId=kb_id)["knowledgeBase"]["status"])
        if status_kb == "ACTIVE":
            break
        if status_kb == "FAILED":
            raise RuntimeError("Knowledge Base entrou em estado FAILED.")
        time.sleep(5)
    else:
        raise TimeoutError("Tempo esgotado aguardando Knowledge Base ficar ACTIVE.")

    ds_resp = bedrock_agent.create_data_source(
        knowledgeBaseId=kb_id,
        name=nome_fonte,
        dataDeletionPolicy="RETAIN",
        dataSourceConfiguration={
            "type": "S3",
            "s3Configuration": {
                "bucketArn": f"arn:aws:s3:::{bucket_origem}",
                "inclusionPrefixes": ["manual/"],
            },
        },
        vectorIngestionConfiguration={
            "chunkingConfiguration": {
                "chunkingStrategy": "NONE",
            }
        },
    )
    ds_id = str(ds_resp["dataSource"]["dataSourceId"])
    estado["ds_id"] = ds_id
    write_estado(caminho_estado, estado)
    print("Data Source criado com chunkingStrategy=NONE (1 arquivo por página).")

    job_resp = bedrock_agent.start_ingestion_job(knowledgeBaseId=kb_id, dataSourceId=ds_id)
    job_id = str(job_resp["ingestionJob"]["ingestionJobId"])
    for _ in range(36):
        job = bedrock_agent.get_ingestion_job(
            knowledgeBaseId=kb_id,
            dataSourceId=ds_id,
            ingestionJobId=job_id,
        )["ingestionJob"]
        status_job = str(job["status"])
        if status_job == "COMPLETE":
            estatisticas = job.get("statistics", {})
            print(f"Ingestão concluída: estatísticas={json.dumps(estatisticas)}")
            return
        if status_job in {"FAILED", "STOPPED"}:
            motivos = job.get("failureReasons", [])
            raise RuntimeError(f"Ingestão falhou com status={status_job}: {motivos}")
        time.sleep(5)
    raise TimeoutError("Tempo esgotado aguardando conclusão da ingestão.")


def run_consultar(sessao: boto3.Session, caminho_estado: Path) -> int:
    estado = read_estado(caminho_estado)
    kb_id = estado["kb_id"]
    runtime = sessao.client("bedrock-agent-runtime")
    falhas = 0
    for pergunta, pagina_esperada in CONSULTAS_ESPERADAS:
        resposta = runtime.retrieve(
            knowledgeBaseId=kb_id,
            retrievalQuery={"text": pergunta},
            retrievalConfiguration={"vectorSearchConfiguration": {"numberOfResults": 3}},
        )
        resultados = resposta.get("retrievalResults", [])
        if not resultados:
            print(f"ERRO | esperada={pagina_esperada} | nenhum resultado retornado | pergunta={pergunta}")
            falhas += 1
            continue
        topo = resultados[0]
        metadata = topo.get("metadata", {})
        documento = metadata.get("documento")
        pagina_retornada = metadata.get("pagina")
        maquina_id = metadata.get("maquinaId")
        pagina_nativa = metadata.get("x-amz-bedrock-kb-document-page-number")
        score = topo.get("score")
        texto = str(topo.get("content", {}).get("text", "")).replace("\n", " ")[:180]
        bateu = pagina_retornada is not None and int(float(str(pagina_retornada))) == pagina_esperada
        if not bateu:
            falhas += 1
        status = "OK" if bateu else "DIVERGENTE"
        print(
            json.dumps(
                {
                    "status": status,
                    "pergunta": pergunta,
                    "pagina_esperada": pagina_esperada,
                    "pagina_metadata": pagina_retornada,
                    "pagina_nativa_kb": pagina_nativa,
                    "documento_metadata": documento,
                    "maquina_metadata": maquina_id,
                    "score": round(float(score), 4) if isinstance(score, (int, float)) else None,
                    "chaves_metadata": sorted(str(k) for k in metadata),
                    "trecho_inicio": texto,
                },
                ensure_ascii=False,
            )
        )
    return falhas


CODIGOS_JA_REMOVIDOS = frozenset({"ResourceNotFoundException", "NoSuchBucket", "NoSuchEntity", "NoSuchKey"})


def wait_remocao_kb(bedrock_agent: Any, kb_id: str) -> bool:
    for _ in range(18):
        try:
            bedrock_agent.get_knowledge_base(knowledgeBaseId=kb_id)
        except ClientError as erro:
            if erro.response.get("Error", {}).get("Code") == "ResourceNotFoundException":
                return True
            raise
        time.sleep(5)
    return False


def run_limpar(sessao: boto3.Session, caminho_estado: Path) -> int:
    estado = read_estado(caminho_estado)
    bedrock_agent = sessao.client("bedrock-agent")
    s3vectors = sessao.client("s3vectors")
    s3 = sessao.client("s3")
    iam = sessao.client("iam")
    falhas = 0

    kb_id = estado.get("kb_id")
    ds_id = estado.get("ds_id")
    if kb_id and ds_id:
        try:
            bedrock_agent.delete_data_source(knowledgeBaseId=kb_id, dataSourceId=ds_id)
            print("Data Source removido.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover Data Source: {codigo}")
    if kb_id:
        try:
            bedrock_agent.delete_knowledge_base(knowledgeBaseId=kb_id)
            if not wait_remocao_kb(bedrock_agent, kb_id):
                falhas += 1
                print("Erro: tempo esgotado aguardando remoção da Knowledge Base.")
                return falhas
            print("Knowledge Base removida e confirmada.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover Knowledge Base: {codigo}")
                return falhas

    bucket_vetores = estado.get("bucket_vetores")
    nome_indice = estado.get("nome_indice")
    if bucket_vetores and nome_indice:
        try:
            s3vectors.delete_index(vectorBucketName=bucket_vetores, indexName=nome_indice)
            print("Índice S3 Vectors removido.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover índice S3 Vectors: {codigo}")
    if bucket_vetores:
        try:
            s3vectors.delete_vector_bucket(vectorBucketName=bucket_vetores)
            print("Bucket S3 Vectors removido.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover bucket S3 Vectors: {codigo}")

    bucket_origem = estado.get("bucket_origem")
    if bucket_origem:
        try:
            objetos = s3.list_objects_v2(Bucket=bucket_origem).get("Contents", [])
            if objetos:
                s3.delete_objects(
                    Bucket=bucket_origem,
                    Delete={"Objects": [{"Key": str(obj["Key"])} for obj in objetos]},
                )
            s3.delete_bucket(Bucket=bucket_origem)
            print("Bucket S3 de origem esvaziado e removido.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover bucket S3 de origem: {codigo}")

    nome_role = estado.get("nome_role")
    nome_politica = estado.get("nome_politica")
    if nome_role and nome_politica:
        try:
            iam.delete_role_policy(RoleName=nome_role, PolicyName=nome_politica)
            print("Política inline da role removida.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover política inline: {codigo}")
    if nome_role:
        try:
            iam.delete_role(RoleName=nome_role)
            print("Role IAM removida.")
        except ClientError as erro:
            codigo = str(erro.response.get("Error", {}).get("Code", ""))
            if codigo not in CODIGOS_JA_REMOVIDOS:
                falhas += 1
                print(f"Erro ao remover role IAM: {codigo}")

    return falhas


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("acao", choices=("criar", "consultar", "limpar"))
    parser.add_argument("--perfil", required=True)
    parser.add_argument("--regiao", default="us-east-1")
    parser.add_argument("--estado", required=True)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    sessao = create_sessao(args.perfil, args.regiao)
    caminho_estado = Path(args.estado)
    if args.acao == "criar":
        run_criar(sessao, args.regiao, caminho_estado)
        return 0
    if args.acao == "consultar":
        falhas = run_consultar(sessao, caminho_estado)
        return 0 if falhas == 0 else 1
    falhas = run_limpar(sessao, caminho_estado)
    return 0 if falhas == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
