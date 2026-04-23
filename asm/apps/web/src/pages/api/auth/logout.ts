// apps/web/src/pages/api/auth/logout.ts
import { NextApiRequest, NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const token = req.cookies["asm_token"] || req.headers.authorization?.replace("Bearer ", "");
  if (token) {
    await prisma.session.deleteMany({ where: { token } }).catch(() => {});
  }

  res.setHeader("Set-Cookie", "asm_token=; HttpOnly; Path=/; Max-Age=0");
  return res.status(200).json({ ok: true });
}
