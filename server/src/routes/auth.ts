import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { signToken } from '../middleware/auth.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  name: z.string().min(1).max(100),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// 2. POST /api/auth/signup -> 201 Created
authRouter.post('/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const existing = await db.query.users.findFirst({
    where: eq(users.email, email),
  });

  if (existing) {
    res.status(409).json({ error: 'Email already registered' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const [created] = await db
    .insert(users)
    .values({
      email,
      passwordHash,
      name: parsed.data.name.trim(),
      role: 'fan',
    })
    .returning();

  const user = {
    id: created.id,
    email: created.email,
    name: created.name,
    role: created.role as 'fan' | 'admin',
  };

  const token = signToken(user);
  res.status(201).json({ token, user });
});

// 3. POST /api/auth/login -> 200 OK
authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload' });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const existing = await db.query.users.findFirst({
    where: eq(users.email, email),
  });

  if (!existing) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const valid = await bcrypt.compare(parsed.data.password, existing.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const user = {
    id: existing.id,
    email: existing.email,
    name: existing.name,
    role: existing.role as 'fan' | 'admin',
  };

  const token = signToken(user);
  res.status(200).json({ token, user });
});