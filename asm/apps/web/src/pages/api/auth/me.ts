// apps/web/src/pages/api/auth/me.ts
import { NextApiResponse } from "next";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  return res.status(200).json({ user: req.user });
}

export default withAuth(handler);
