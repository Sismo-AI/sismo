export function focar(elemento: HTMLElement | null): void {
  const atual = document.activeElement;
  const area = elemento?.closest('article, main');
  if (!atual || atual === document.body || area?.contains(atual)) elemento?.focus();
}
