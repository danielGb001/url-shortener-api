import { QueryFailedError } from 'typeorm';

export function isUniqueViolationOn(error: unknown, column: string): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as
    | { code?: string; detail?: string }
    | undefined;
  return (
    driverError?.code === '23505' &&
    (driverError.detail?.includes(`(${column})`) ?? false)
  );
}
