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

export class EmailTakenError extends AppError {
  constructor() {
    super('An account with this email already exists', 409, 'EMAIL_TAKEN');
  }
}

export class InvalidRefreshTokenError extends AppError {
  constructor() {
    super('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }
}

export class InvalidCredentialsError extends AppError {
  constructor() {
    super('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }
}

export class UnauthorizedError extends AppError {
  constructor() {
    super('Authentication required', 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor() {
    super('You do not have permission to do this', 403, 'FORBIDDEN');
  }
}

export class UrlNotFoundError extends AppError {
  constructor() {
    super('Link not found', 404, 'URL_NOT_FOUND');
  }
}

export class UrlGoneError extends AppError {
  constructor() {
    super('This link has expired or was deactivated', 410, 'URL_GONE');
  }
}

export class RateLimitedError extends AppError {
  constructor() {
    super('Too many requests, try again later', 429, 'RATE_LIMITED');
  }
}

export class QuotaExceededError extends AppError {
  constructor(quota: number) {
    super(`You have reached the limit of ${quota} links`, 403, 'QUOTA_EXCEEDED');
  }
}

export class DestinationNotAllowedError extends AppError {
  constructor() {
    super('The destination must resolve to a public address', 422, 'DESTINATION_NOT_ALLOWED');
  }
}
