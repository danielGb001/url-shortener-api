import { Repository } from 'typeorm';
import {
  EmailTakenError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
} from '../../exceptions/app-errors';
import { isUniqueViolationOn } from '../../utils/pg-error';
import { User, UserRole } from '../users/user.entity';
import { LoginInput, RegisterInput } from './auth.schemas';
import { PasswordHasher } from './password-hasher';
import { RefreshTokenService } from './refresh-token.service';
import { TokenService } from './token.service';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PublicUser;
}

const toPublicUser = (user: User): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
});

export class AuthService {
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: Repository<User>,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly accessTtlSeconds: number,
  ) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const passwordHash = await this.hasher.hash(input.password);

    try {
      const user = await this.users.save(
        this.users.create({ name: input.name, email: input.email, passwordHash }),
      );
      return toPublicUser(user);
    } catch (error) {
      if (isUniqueViolationOn(error, 'email')) throw new EmailTakenError();
      throw error;
    }
  }

  async login(input: LoginInput): Promise<AuthTokens> {
    const user = await this.users.findOneBy({ email: input.email });

    // Always run exactly one hash verification, even for unknown emails,
    // so the response time does not reveal which emails are registered.
    const hashToCheck = user?.passwordHash ?? (await this.getDummyHash());
    const passwordOk = await this.hasher.verify(hashToCheck, input.password);

    if (!user || !passwordOk) throw new InvalidCredentialsError();

    const accessToken = this.tokens.signAccessToken({ sub: user.id, role: user.role });
    const refresh = await this.refreshTokens.issue(user.id);

    return {
      accessToken,
      refreshToken: refresh.token,
      expiresIn: this.accessTtlSeconds,
      user: toPublicUser(user),
    };
  }

  async refresh(presentedToken: string): Promise<AuthTokens> {
    const rotated = await this.refreshTokens.rotate(presentedToken);
    const user = await this.users.findOneBy({ id: rotated.userId });
    if (!user) throw new InvalidRefreshTokenError();

    return {
      accessToken: this.tokens.signAccessToken({ sub: user.id, role: user.role }),
      refreshToken: rotated.token,
      expiresIn: this.accessTtlSeconds,
      user: toPublicUser(user),
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash('dummy-password-for-timing-only');
    return this.dummyHash;
  }
}
