import 'vite';
import type { InlineConfig } from 'vitest';

// Vitest 2 augments its nested Vite 5. Extend the project's Vite 6 with the
// same typed options so the shared config checks the actual Vitest schema.
declare module 'vite' {
  interface UserConfig {
    test?: InlineConfig;
  }
}
