import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Dev only: the frame audit (src/dev/audit.js) and the film renderer (src/dev/film.js) post frames here,
// into tools/audit/ or tools/film/.
const auditSink = {
  name: 'audit-sink',
  configureServer(server) {
    server.middlewares.use('/__audit', (req, res) => {
      const q = new URL(req.url, 'http://x').searchParams;
      const name = path.basename(q.get('name') || 'out.bin');
      const sub = q.get('dir') === 'film' ? 'film' : 'audit';
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        let buf = Buffer.concat(chunks);
        if (name.endsWith('.jpg') && buf.subarray(0, 5).toString() === 'data:') buf = Buffer.from(buf.toString().replace(/^data:image\/jpeg;base64,/, ''), 'base64');
        const dir = path.resolve('tools/' + sub);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, name), buf);
        res.end('ok');
      });
    });
  },
};
export default defineConfig({ plugins: [react(), auditSink], server: { host: '127.0.0.1' }, assetsInclude: ['**/*.exr'] });
