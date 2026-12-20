// Operator-only launcher. Never import this from an HTTP handler or a build hook.
import { randomBytes } from 'node:crypto';
import { LuxorSandbox } from '@luxorai/sandbox';

const hour = 3600_000;
const setup = `set -eu
cd /home/tenki/santa
chmod 600 auth
curl -fsSL --max-time 120 https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf -o model.gguf
curl -fsSL --max-time 60 https://github.com/ggml-org/llama.cpp/releases/download/b13558/llama-b13558-bin-ubuntu-x64.tar.gz -o cpu.tgz
mkdir cpu
tar xzf cpu.tgz -C cpu --strip-components=1
nohup ./cpu/llama-server -m model.gguf -t 4 -c 4096 -np 2 --host 0.0.0.0 --port 8088 \\
  --api-key-file auth --no-webui --log-disable >/dev/null 2>&1 </dev/null &
for i in $(seq 1 30); do
  if curl -fs http://127.0.0.1:8088/health >/dev/null; then exit 0; fi
  sleep 1
done
exit 1`;

export async function launch(client = new LuxorSandbox()) {
  const session = await client.create({
    name: 'santa-v5', cpuCores: 4, memoryMb: 8192, diskSizeGb: 5,
    sticky: false, maxDurationMs: 20 * 60000, pauseRetentionMs: 60000,
  });
  try {
    const token = randomBytes(32).toString('hex');
    const dir = await session.exec(['mkdir', '-m', '700', '/home/tenki/santa']);
    if (dir.exitCode !== 0) throw Error('Cannot initialize model directory');
    await session.writeFile('/home/tenki/santa/auth', token + '\n');
    const run = await session.exec(['bash', '-lc', setup], { timeoutMs: 225000 });
    if (run.exitCode !== 0) throw Error('Model startup failed, exit ' + run.exitCode);
    const port = await session.exposePort(8088, { ttlMs: 72 * hour });
    const url = new URL('/v1/models', port.previewUrl);
    if (url.protocol !== 'https:') throw Error('Expected HTTPS');
    const probe = (headers) => fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if ((await probe({})).status !== 401) throw Error('Model authentication check failed');
    const authorized = await probe({ Authorization: 'Bearer ' + token });
    if (!authorized.ok || !(await authorized.json()).data?.length) throw Error('Model probe failed');
    return { session, config: { url: url.origin, token, until: session.timeoutAt.getTime() } };
  } catch (error) {
    await session.close();
    throw error;
  }
}

// Extend only after testing. Keep the original 20-minute trial inside the 72 hours.
export async function activate({ session, config }) {
  const deadline = config.until + 72 * hour - 20 * 60000;
  for (let i = 0; i < 3; i++) {
    await session.refresh();
    const remaining = deadline - session.timeoutAt.getTime();
    if (remaining < 1000) break;
    await session.extend(Math.min(24 * hour, remaining));
  }
  await session.refresh();
  config.until = session.timeoutAt.getTime();
  if (config.until > deadline + 1000) {
    await session.close();
    throw Error('Unexpected session duration');
  }
}
