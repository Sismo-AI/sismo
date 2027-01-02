import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

HTMLCanvasElement.prototype.getContext = () => null;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
});
