import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: '../.env' });
dotenv.config();

const envSchema = z.object({
    PORT: z.coerce.number().default(4000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default('redis://localhost:6380'),
    JWT_SECRET: z.string().default('super-secret-krikbuzz-signing-key-change-in-prod'),
    SIMULATOR_INTERVAL_MS: z.coerce.number().min(500).max(3000).default(2500),
    GEMINI_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    AI_TIMEOUT_MS: z.coerce.number().min(500).max(15000).default(3500),
  });

export const config = envSchema.parse(process.env);