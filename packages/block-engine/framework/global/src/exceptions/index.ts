import { ErrorCode } from './code.js';

export class BlockSuiteError extends Error {
  static ErrorCode = ErrorCode;

  code: ErrorCode;

  isFatal: boolean;

  constructor(code: ErrorCode, message: string, options?: { cause: Error }) {
    super(message, options);
    this.name = 'BlockSuiteError';
    this.code = code;
    this.isFatal = code >= 10000;
  }
}

export function handleError(error: Error) {
  if (!(error instanceof BlockSuiteError)) {
    throw error;
  }

  if (error.isFatal) {
    throw new Error(
      // AhaFrog: upstream's wording named its own product; this can reach
      // the note's error banner
      'The note editor hit an error it cannot recover from.',
      { cause: error }
    );
  }

  console.error(
    "The note editor hit an error; it can be ignored if the note still works."
  );
  console.error(error.stack);
}

export * from './code.js';
