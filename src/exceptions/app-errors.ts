export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class AliasTakenError extends AppError {
  constructor(alias: string) {
    super(`Alias '${alias}' is already taken`, 409, 'ALIAS_TAKEN');
  }
}

export class CodeGenerationError extends AppError {
  constructor(attempts: number) {
    super(
      `Could not generate a unique short code after ${attempts} attempts`,
      500,
      'CODE_GENERATION_FAILED',
    );
  }
}
