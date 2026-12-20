import { defineConfig } from 'vite';
import { projectId, publicLine } from './lib/shipmas.js';

export default defineConfig({
  plugins: [
    {
      name: 'public-santa-contact',
      transformIndexHtml(html) {
        const line = publicLine();
        const id = projectId();
        return {
          html: line
            ? html.replace(
                'id="textStart" hidden',
                'id="textStart" href="sms:' + line + '?&amp;body=START"',
              )
            : html,
          tags: id
            ? [
                {
                  tag: 'script',
                  attrs: {
                    defer: true,
                    src: 'https://app.merryshipmas.com/u.js',
                    'data-project': id,
                  },
                  injectTo: 'head',
                },
              ]
            : [],
        };
      },
    },
  ],
});
