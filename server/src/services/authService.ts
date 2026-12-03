import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { UserModel } from '../models/User';
import { signJwtToken } from '../middleware/auth';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';

export interface AuthResult {
  token: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: 'admin' | 'operator';
  };
}

export async function registerUser(input: {
  email: string;
  name: string;
  password: string;
  role?: 'admin' | 'operator';
}): Promise<AuthResult> {
  const existing = await UserModel.findOne({ email: input.email.toLowerCase() });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const totalUsers = await UserModel.countDocuments();
  if (env.DISABLE_PUBLIC_REGISTER && totalUsers > 0) {
    throw new ForbiddenError('Public registration is disabled by administrator configuration');
  }
  const role = totalUsers === 0 ? 'admin' : input.role ?? 'operator';

  const user = await UserModel.create({
    email: input.email.toLowerCase(),
    name: input.name,
    passwordHash,
    role,
  });

  const payload = {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
  };

  return {
    token: signJwtToken(payload),
    user: payload,
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  const user = await UserModel.findOne({ email: input.email.toLowerCase() }).select(
    '+passwordHash',
  );
  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const matches = await bcrypt.compare(input.password, user.passwordHash);
  if (!matches) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const payload = {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
  };

  return {
    token: signJwtToken(payload),
    user: payload,
  };
}

export async function getUserById(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new NotFoundError('User account not found');
  }
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}
