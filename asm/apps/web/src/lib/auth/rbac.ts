// TEMP DEV MODE AUTH BYPASS
import { NextApiRequest, NextApiResponse } from "next";
import { UserRole } from "@prisma/client";

export interface AuthenticatedRequest extends NextApiRequest {
  user?: {
    id: string;
    email: string;
    role: UserRole;
    name: string;
  };
}

// 🔥 DEV BYPASS (no JWT, no DB)
export function withAuth(
  handler: (req: AuthenticatedRequest, res: NextApiResponse) => Promise<void>,
  options?: { requireRole?: UserRole; permission?: any }
) {
  return async (req: AuthenticatedRequest, res: NextApiResponse) => {
    // Inject fake admin user
    req.user = {
      id: "dev-user",
      email: "admin@asm.com",
      role: "ADMIN",
      name: "Dev Admin"
    };

    return handler(req, res);
  };
}

// Keep these for compatibility
export function hasRole() { return true; }
export function can() { return true; }
export function signToken() { return "dev-token"; }
export function signRefreshToken() { return "dev-refresh"; }
