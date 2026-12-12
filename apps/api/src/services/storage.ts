import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const p = (userId: string, key: string) => path.join(config.UPLOAD_DIR, userId, key);

export async function saveFile(userId: string, key: string, data: Buffer) {
  await mkdir(path.join(config.UPLOAD_DIR, userId), { recursive: true });
  await writeFile(p(userId, key), data, { mode: 0o600 });
}
export const readStored = (userId: string, key: string) => readFile(p(userId, key));
export const removeFile = (userId: string, key: string | null | undefined) =>
  key ? rm(p(userId, key), { force: true }) : Promise.resolve();
export const removeUserDir = (userId: string) => rm(path.join(config.UPLOAD_DIR, userId), { recursive: true, force: true });
