import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { User } from "../models/User.model";
import { Actions, AppAbility, Subjects, UserRole, defineAbilityFor } from "../casl/ability";
import { ApiError } from "../utils/ApiResponse";

export interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    role: UserRole;
  };
  ability?: AppAbility;
}

interface JwtPayload {
  sub: string;
  role: UserRole;
}

export async function authenticate(req: AuthRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : req.cookies?.accessToken;

  if (!token) {
    throw new ApiError(401, "Authentication required");
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    const user = await User.findById(decoded.sub).select("-password").lean();

    if (!user || !user.isActive) {
      throw new ApiError(401, "Invalid or inactive user");
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role as UserRole,
    };
    req.ability = defineAbilityFor(req.user.role);
    next();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(401, "Invalid or expired token");
  }
}

export function authorize(action: Actions, subject: Subjects) {
  return (req: AuthRequest, _res: Response, next: NextFunction) => {
    if (!req.ability) {
      throw new ApiError(401, "Authentication required");
    }
    if (!req.ability.can(action, subject)) {
      throw new ApiError(403, `Forbidden: cannot ${action} ${subject}`);
    }
    next();
  };
}
