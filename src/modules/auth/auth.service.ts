import { Repository } from 'typeorm';
import { EmailTakenError } from '../../exceptions/app-errors';
import { isUniqueViolationOn } from '../../utils/pg-error';
import { User, UserRole } from '../users/user.entity';
import { RegisterInput } from './auth.schemas';
import { PasswordHasher } from './password-hasher';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export class AuthService {
  constructor(
    private readonly users: Repository<User>,
    private readonly hasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const passwordHash = await this.hasher.hash(input.password);

    try {
      const user = await this.users.save(
        this.users.create({
          name: input.name,
          email: input.email,
          passwordHash,
        }),
      );
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      };
    } catch (error) {
      if (isUniqueViolationOn(error, 'email')) throw new EmailTakenError();
      throw error;
    }
  }
}
