import { Repository } from 'typeorm';
import {
  AliasTakenError,
  CodeGenerationError,
} from '../../exceptions/app-errors';
import { isUniqueViolationOn } from '../../utils/pg-error';
import { Url } from './url.entity';

export interface CreateUrlInput {
  userId: string;
  originalUrl: string;
  customAlias?: string;
  expiresAt?: Date;
}

export const MAX_CODE_ATTEMPTS = 5;

export async function createUrl(
  repo: Repository<Url>,
  input: CreateUrlInput,
  generateCode: () => string,
  onAttempt?: (code: string) => void,
): Promise<Url> {
  const build = (shortCode: string, isCustom: boolean): Url =>
    repo.create({
      userId: input.userId,
      originalUrl: input.originalUrl,
      shortCode,
      isCustom,
      expiresAt: input.expiresAt ?? null,
    });

  // Custom alias: the user chose this exact name, so never retry.
  if (input.customAlias !== undefined) {
    try {
      return await repo.save(build(input.customAlias, true));
    } catch (error) {
      if (isUniqueViolationOn(error, 'short_code')) {
        throw new AliasTakenError(input.customAlias);
      }
      throw error;
    }
  }

  // Generated code: insert directly, and let the database reject duplicates.
  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateCode();
    onAttempt?.(code);
    try {
      return await repo.save(build(code, false));
    } catch (error) {
      if (!isUniqueViolationOn(error, 'short_code')) throw error;
      // Collision: loop and try a new code.
    }
  }
  throw new CodeGenerationError(MAX_CODE_ATTEMPTS);
}
