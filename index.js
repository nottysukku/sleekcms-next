#!/usr/bin/env node
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const https = require('https');
const chalk = require('chalk');
const ora = require('ora');
const boxen = require('boxen');
const inquirer = require('inquirer');

let OpenAI;
try {
  OpenAI = require('openai').default || require('openai');
} catch (e) {
  // OpenAI not installed yet
}

let Anthropic;
try {
  Anthropic = require('@anthropic-ai/sdk').default || require('@anthropic-ai/sdk');
} catch (e) {
  // Anthropic not installed yet
}

// Parse token to extract environment, siteId, and apiKey
function parseToken(token) {
  const parts = token.split('-');
  if (parts.length < 3) {
    throw new Error('Invalid token format. Expected: environment-siteId-apiKey');
  }
  return {
    environment: parts[0],
    siteId: parts[1],
    apiKey: parts.slice(2).join('-'),
  };
}

// Fetch SleekCMS data
async function fetchSleekCmsData(token) {
  const { environment, siteId, apiKey } = parseToken(token);
  const baseUrl = `https://${environment}.sleekcms.com`;
  const url = `${baseUrl}/${siteId}/latest`;

  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        'Authorization': token,
        'Content-Type': 'application/json',
      },
    };

    https.get(url, options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) {
            reject(new Error(`Failed to fetch data: ${res.statusCode} ${data}`));
          } else {
            resolve(JSON.parse(data));
          }
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', (e) => {
      reject(e);
    });
  });
}

// Infer pages, collections, and structure from SleekCMS data
function inferStructure(cmsData) {
  const pages = cmsData.pages || [];
  const entries = cmsData.entries || {};
  
  const structure = {
    pages: pages.map(page => ({
      title: page.title,
      slug: page._path || '/',
      id: page._id,
      fields: Object.keys(page).filter(k => !k.startsWith('_')),
      content: page,
    })),
    collections: inferCollections(cmsData),
    entries: entries,
  };

  return structure;
}

// Infer collections from pages
function inferCollections(cmsData) {
  const collections = {};
  const pages = cmsData.pages || [];

  pages.forEach(page => {
    Object.entries(page).forEach(([key, value]) => {
      if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'object') {
        if (!collections[key]) {
          collections[key] = {
            name: key,
            items: value,
            schema: Object.keys(value[0]).filter(k => !k.startsWith('_')),
          };
        }
      }
    });
  });

  return collections;
}

// Generate component code for different field types
function generateFieldComponent(fieldName, value, depth = 0) {
  const indent = '  '.repeat(depth + 2);

  if (value === null || value === undefined || value === '') {
    return '';
  }

  // Handle image objects (with url field)
  if (typeof value === 'object' && !Array.isArray(value) && value.url) {
    return `${indent}<div className="my-8 rounded-lg overflow-hidden">
${indent}  <img 
${indent}    src="${value.url}" 
${indent}    alt="${value.description || value.alt || fieldName}"
${indent}    className="w-full h-auto"
${indent}  />
${indent}  ${value.attribution?.name ? `<p className="text-sm text-gray-600 mt-2">Photo by ${value.attribution.name}</p>` : ''}
${indent}</div>`;
  }

  // Handle video objects (with video_url field)
  if (typeof value === 'object' && !Array.isArray(value) && value.video_url) {
    return `${indent}<div className="my-8 rounded-lg overflow-hidden aspect-video">
${indent}  <iframe 
${indent}    src="${value.video_url}" 
${indent}    className="w-full h-full"
${indent}    allowFullScreen
${indent}  />
${indent}</div>`;
  }

  // Handle arrays (collections/blocks)
  if (Array.isArray(value) && value.length > 0) {
    const firstItem = value[0];
    
    // Product cards (identified by product_name or _block === 'productcard')
    if (firstItem.product_name || firstItem._block === 'productcard') {
      return `${indent}<section className="my-12">
${indent}  <h2 className="text-3xl font-bold mb-8">${fieldName.replace(/_/g, ' ').toUpperCase()}</h2>
${indent}  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
${value.map((item, idx) => `${indent}    <div key="${idx}" className="bg-white border border-gray-200 rounded-lg overflow-hidden hover:shadow-xl transition-shadow">
${indent}      ${item.product_image?.url ? `<img src="${item.product_image.url}" alt="${item.product_name}" className="w-full h-56 object-cover" />` : ''}
${indent}      <div className="p-6">
${indent}        <h3 className="text-xl font-bold mb-3">${item.product_name || ''}</h3>
${indent}        ${item.product_description ? `<div className="text-gray-700 mb-4 text-sm" dangerouslySetInnerHTML={{ __html: \`${item.product_description.replace(/\`/g, '\\\`').replace(/\$/g, '\\$')}\` }} />` : ''}
${indent}        ${item.price ? `<p className="text-2xl font-bold text-green-600 mb-4">${item.price}</p>` : ''}
${indent}        ${item.cta_text ? `<button className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-lg transition-colors">${item.cta_text}</button>` : ''}
${indent}      </div>
${indent}    </div>`).join('\n')}
${indent}  </div>
${indent}</section>`;
    }

    // String array (menu items, job list, etc.)
    if (typeof firstItem === 'string') {
      return `${indent}<section className="my-8">
${indent}  <h2 className="text-2xl font-bold mb-6">${fieldName.replace(/_/g, ' ').toUpperCase()}</h2>
${indent}  <ul className="space-y-3">
${value.map((item, idx) => `${indent}    <li key="${idx}" className="flex items-start">
${indent}      <span className="text-blue-600 mr-3 mt-1">•</span>
${indent}      <span className="text-gray-800">${item}</span>
${indent}    </li>`).join('\n')}
${indent}  </ul>
${indent}</section>`;
    }

    // Generic object array (images, portfolio items, etc.)
    if (typeof firstItem === 'object') {
      // Image galleries
      if (firstItem.url && firstItem.attribution) {
        return `${indent}<section className="my-12">
${indent}  <h2 className="text-3xl font-bold mb-8">${fieldName.replace(/_/g, ' ').toUpperCase()}</h2>
${indent}  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
${value.map((item, idx) => `${indent}    <div key="${idx}" className="rounded-lg overflow-hidden shadow-md hover:shadow-xl transition-shadow">
${indent}      <img src="${item.url}" alt="${item.description || ''}" className="w-full h-64 object-cover" />
${indent}      ${item.description ? `<div className="p-4"><p className="text-sm text-gray-700">${item.description}</p></div>` : ''}
${indent}    </div>`).join('\n')}
${indent}  </div>
${indent}</section>`;
      }
      
      // Portfolio items with title/heading
      const hasTitle = firstItem.heading || firstItem.title || firstItem.label;
      if (hasTitle) {
        return `${indent}<section className="my-8">
${indent}  <h2 className="text-2xl font-bold mb-6">${fieldName.replace(/_/g, ' ').toUpperCase()}</h2>
${indent}  <div className="space-y-6">
${value.map((item, idx) => {
  const itemTitle = item.heading || item.title || item.label || '';
  const itemDesc = item.description || item.content || '';
  const itemImage = item.image?.url || item.hero_image?.url || item.portfolio_image?.url;
  return `${indent}    <div key="${idx}" className="border-l-4 border-blue-600 pl-4 ${itemImage ? 'flex gap-4' : ''}">
${indent}      ${itemImage ? `<img src="${itemImage}" alt="${itemTitle}" className="w-32 h-32 object-cover rounded" />` : ''}
${indent}      <div>
${indent}        ${itemTitle ? `<h3 className="font-bold text-lg mb-2">${itemTitle}</h3>` : ''}
${indent}        ${itemDesc ? `<p className="text-gray-700">${itemDesc}</p>` : ''}
${indent}      </div>
${indent}    </div>`;
}).join('\n')}
${indent}  </div>
${indent}</section>`;
      }
      
      // Generic object display
      return `${indent}<section className="my-8">
${indent}  <h2 className="text-2xl font-bold mb-6">${fieldName.replace(/_/g, ' ').toUpperCase()}</h2>
${indent}  <div className="grid gap-4">
${value.map((item, idx) => `${indent}    <div key="${idx}" className="p-4 border rounded-lg">
${indent}      <pre className="text-sm overflow-auto">{JSON.stringify(item, null, 2)}</pre>
${indent}    </div>`).join('\n')}
${indent}  </div>
${indent}</section>`;
    }
  }

  // Handle empty arrays
  if (Array.isArray(value) && value.length === 0) {
    return '';
  }

  // Handle HTML strings
  if (typeof value === 'string') {
    if (value.includes('<') && value.includes('>')) {
      // Check if it's long HTML (like menu templates)
      if (value.length > 200) {
        return `${indent}<section className="prose prose-sm max-w-none my-8 prose-headings:font-bold prose-h1:text-3xl prose-h2:text-2xl prose-a:text-blue-600">
${indent}  <div dangerouslySetInnerHTML={{ __html: \`${value.replace(/\`/g, '\\\`').replace(/\$/g, '\\$')}\` }} />
${indent}</section>`;
      }
      // Short HTML (like intro text)
      return `${indent}<div className="my-6 text-gray-700" dangerouslySetInnerHTML={{ __html: \`${value.replace(/\`/g, '\\\`').replace(/\$/g, '\\$')}\` }} />`;
    }

    // Regular text string
    if (value.length > 80) {
      return `${indent}<p className="text-gray-700 leading-relaxed my-4 text-lg">${value}</p>`;
    }

    // Short text (like button text, labels)
    if (value.length > 0) {
      return `${indent}<div className="my-3">
${indent}  <span className="inline-block px-4 py-2 bg-gray-100 rounded-md text-gray-800">${value}</span>
${indent}</div>`;
    }
  }

  // Handle plain objects (non-array, non-image)
  if (typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value).filter(k => !k.startsWith('_'));
    if (keys.length > 0) {
      return `${indent}<div className="my-6 p-6 bg-gray-50 rounded-lg">
${indent}  <h3 className="font-bold text-lg mb-4">${fieldName.replace(/_/g, ' ').toUpperCase()}</h3>
${keys.map(key => {
  const val = value[key];
  if (typeof val === 'string') {
    return `${indent}  <div className="mb-2">
${indent}    <span className="font-semibold text-gray-600">${key}:</span> ${val}
${indent}  </div>`;
  }
  return '';
}).filter(Boolean).join('\n')}
${indent}</div>`;
    }
  }

  return '';
}

// Generate Next.js page component using AI
async function generatePageComponentWithAI(page, structure, aiConfig) {
  if (!aiConfig) {
    return generatePageComponent(page, structure);
  }

  try {
    if (aiConfig.provider === 'openai') {
      return await generateWithOpenAI(page, aiConfig.apiKey);
    } else if (aiConfig.provider === 'claude') {
      return await generateWithClaude(page, aiConfig.apiKey);
    } else if (aiConfig.provider === 'gemini') {
      return await generateWithGemini(page, aiConfig.apiKey);
    }
  } catch (error) {
    console.log(`⚠️  AI generation failed for ${page.slug}, using fallback: ${error.message}`);
  }
  
  return generatePageComponent(page, structure);
}

async function generateWithOpenAI(page, apiKey) {
  if (!OpenAI) {
    throw new Error('OpenAI SDK not available');
  }

  const openai = new OpenAI({ apiKey });
  
  const prompt = `You are an expert Next.js developer. Generate a beautiful, modern React component for this page.

Page Data:
${JSON.stringify(page.content, null, 2)}

Requirements:
- Use 'use client' directive
- Component name: ${page.slug === '/' ? 'Home' : page.slug.split('/').filter(Boolean).map(s => s.charAt(0).toUpperCase() + s.slice(1)).join('')}
- Use Tailwind CSS classes for styling (already configured)
- Make it responsive (mobile-first)
- Use modern design patterns
- For arrays of products with product_name, create beautiful grid layouts
- For HTML content, use dangerouslySetInnerHTML with prose classes
- For images with url field, create responsive img tags
- For string arrays, create styled lists
- Main container should use: className="min-h-screen bg-white"
- Content wrapper: className="container mx-auto max-w-5xl px-4"
- Make it visually appealing with proper spacing, hover effects, and professional styling

Return ONLY the React component code, nothing else. No markdown, no explanations.`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.7,
    max_tokens: 2000,
  });

  let cleanCode = response.choices[0].message.content.trim();
  if (cleanCode.startsWith('```')) {
    cleanCode = cleanCode.replace(/```[a-z]*\n?/g, '').trim();
  }
  
  return cleanCode;
}

async function generateWithClaude(page, apiKey) {
  if (!Anthropic) {
    throw new Error('Anthropic SDK not available');
  }

  const client = new Anthropic({ apiKey });
  
  const prompt = `You are an expert Next.js developer. Generate a beautiful, modern React component for this page.

Page Data:
${JSON.stringify(page.content, null, 2)}

Requirements:
- Use 'use client' directive
- Component name: ${page.slug === '/' ? 'Home' : page.slug.split('/').filter(Boolean).map(s => s.charAt(0).toUpperCase() + s.slice(1)).join('')}
- Use Tailwind CSS classes for styling (already configured)
- Make it responsive (mobile-first)
- Use modern design patterns
- For arrays of products with product_name, create beautiful grid layouts
- For HTML content, use dangerouslySetInnerHTML with prose classes
- For images with url field, create responsive img tags
- For string arrays, create styled lists
- Main container should use: className="min-h-screen bg-white"
- Content wrapper: className="container mx-auto max-w-5xl px-4"
- Make it visually appealing with proper spacing, hover effects, and professional styling

Return ONLY the React component code, nothing else. No markdown, no explanations.`;

  const message = await client.messages.create({
    model: 'claude-3-sonnet-20240229',
    max_tokens: 2000,
    messages: [
      { role: 'user', content: prompt }
    ],
  });

  let cleanCode = message.content[0].type === 'text' ? message.content[0].text : '';
  cleanCode = cleanCode.trim();
  if (cleanCode.startsWith('```')) {
    cleanCode = cleanCode.replace(/```[a-z]*\n?/g, '').trim();
  }
  
  return cleanCode;
}

async function generateWithGemini(page, apiKey) {
  // Gemini API via fetch
  const prompt = `You are an expert Next.js developer. Generate a beautiful, modern React component for this page.

Page Data:
${JSON.stringify(page.content, null, 2)}

Requirements:
- Use 'use client' directive
- Component name: ${page.slug === '/' ? 'Home' : page.slug.split('/').filter(Boolean).map(s => s.charAt(0).toUpperCase() + s.slice(1)).join('')}
- Use Tailwind CSS classes for styling (already configured)
- Make it responsive (mobile-first)
- Use modern design patterns
- For arrays of products with product_name, create beautiful grid layouts
- For HTML content, use dangerouslySetInnerHTML with prose classes
- For images with url field, create responsive img tags
- For string arrays, create styled lists
- Main container should use: className="min-h-screen bg-white"
- Content wrapper: className="container mx-auto max-w-5xl px-4"
- Make it visually appealing with proper spacing, hover effects, and professional styling

Return ONLY the React component code, nothing else. No markdown, no explanations.`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: prompt
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2000,
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.statusCode}`);
  }

  const data = await response.json();
  let cleanCode = data.candidates[0].content.parts[0].text.trim();
  if (cleanCode.startsWith('```')) {
    cleanCode = cleanCode.replace(/```[a-z]*\n?/g, '').trim();
  }
  
  return cleanCode;
}

// Generate Next.js page component (fallback template-based)
function generatePageComponent(page, structure) {
  const { title, slug, content, fields } = page;
  
  const componentName = slug === '/' 
    ? 'Home' 
    : slug
        .split('/')
        .filter(Boolean)
        .map(s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ''))
        .join('');

  const pageTitle = title || 'Page';

  const fieldContent = fields
    .map(f => {
      const value = content[f];
      if (f.startsWith('_')) return '';
      return generateFieldComponent(f, value);
    })
    .filter(Boolean)
    .join('\n');

  return `'use client';

export default function ${componentName}() {
  return (
    <main className="min-h-screen bg-white">
      <div className="container mx-auto max-w-5xl px-4">
        ${title ? `<h1 className="text-4xl md:text-5xl font-bold py-8">${pageTitle}</h1>` : ''}
        ${fieldContent}
      </div>
    </main>
  );
}`;
}

// Create Next.js app structure
async function createNextApp(dest, appName, token, structure, aiConfig) {
  // Create directories
  const dirs = [
    'app',
    'app/components',
    'app/lib',
    'public',
  ];

  for (const dir of dirs) {
    await fsp.mkdir(path.join(dest, dir), { recursive: true });
  }

  // Create package.json
  const pkg = {
    name: appName,
    version: '0.1.0',
    description: 'Next.js app generated from SleekCMS',
    scripts: {
      dev: 'next dev',
      build: 'next build',
      start: 'next start',
      lint: 'next lint',
    },
    dependencies: {
      react: '^18.2.0',
      'react-dom': '^18.2.0',
      next: '^14.0.0',
    },
    devDependencies: {
      '@types/node': '^20.0.0',
      '@types/react': '^18.0.0',
      '@types/react-dom': '^18.0.0',
      autoprefixer: '^10.4.0',
      postcss: '^8.4.0',
      tailwindcss: '^3.3.0',
      typescript: '^5.0.0',
    },
  };

  await fsp.writeFile(
    path.join(dest, 'package.json'),
    JSON.stringify(pkg, null, 2)
  );

  // Create tsconfig.json
  const tsconfig = {
    compilerOptions: {
      target: 'ES2020',
      useDefineForClassFields: true,
      lib: ['ES2020', 'DOM', 'DOM.Iterable'],
      module: 'ESNext',
      skipLibCheck: true,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      strict: true,
      resolveJsonModule: true,
      moduleResolution: 'bundler',
      baseUrl: '.',
      paths: {
        '@/*': ['./*'],
      },
    },
    include: ['**/*.ts', '**/*.tsx'],
  };

  await fsp.writeFile(
    path.join(dest, 'tsconfig.json'),
    JSON.stringify(tsconfig, null, 2)
  );

  // Create next.config.js
  const nextConfig = `/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};

module.exports = nextConfig;`;

  await fsp.writeFile(path.join(dest, 'next.config.js'), nextConfig);

  // Create .gitignore
  const gitignore = `node_modules/
.next/
*.local
.env.local
.env.*.local
.DS_Store`;

  await fsp.writeFile(path.join(dest, '.gitignore'), gitignore);

  // Create global styles
  const globalStyles = `@import 'tailwindcss/base';
@import 'tailwindcss/components';
@import 'tailwindcss/utilities';

body {
  font-family: system-ui, -apple-system, sans-serif;
}`;

  await fsp.writeFile(path.join(dest, 'app', 'globals.css'), globalStyles);

  // Create tailwind.config.ts
  const tailwindConfig = `import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}
export default config`;

  await fsp.writeFile(path.join(dest, 'tailwind.config.ts'), tailwindConfig);

  // Create postcss.config.js
  const postcssConfig = `module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}`;

  await fsp.writeFile(path.join(dest, 'postcss.config.js'), postcssConfig);

  // Create lib/sleekcms.ts
  const sleekLib = `export async function fetchCmsData() {
  const token = process.env.SLEEKCMS_TOKEN;
  const apiUrl = process.env.SLEEKCMS_API_URL;
  
  if (!token || !apiUrl) {
    throw new Error('Missing SLEEKCMS_TOKEN or SLEEKCMS_API_URL');
  }

  const response = await fetch(apiUrl, {
    headers: {
      'Authorization': \`Bearer \${token}\`,
    },
  });

  if (!response.ok) {
    throw new Error(\`Failed to fetch CMS data: \${response.status}\`);
  }

  return response.json();
}`;

  await fsp.writeFile(path.join(dest, 'app', 'lib', 'sleekcms.ts'), sleekLib);

  // Create pages with AI generation
  const pages = structure.pages;
  const useAI = !!aiConfig;
  
  if (useAI) {
    console.log(chalk.magenta(`🤖 Generating components with ${aiConfig.provider.toUpperCase()}...`));
  } else {
    console.log(chalk.blue('📝 Generating components with templates...'));
  }
  
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const spinner = ora(`[${i + 1}/${pages.length}] ${page.title}`).start();
    
    const slug = page.slug === '/' ? 'page.tsx' : `${page.slug.slice(1)}/page.tsx`;
    const dir = path.dirname(path.join(dest, 'app', slug));
    await fsp.mkdir(dir, { recursive: true });
    
    const component = await generatePageComponentWithAI(page, structure, aiConfig);
    await fsp.writeFile(path.join(dir, path.basename(slug)), component);
    
    spinner.succeed(chalk.green(`[${i + 1}/${pages.length}] ${page.title}`));
  }

  // Create layout.tsx
  const layout = `import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '${appName}',
  description: 'Generated from SleekCMS',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}`;

  await fsp.writeFile(path.join(dest, 'app', 'layout.tsx'), layout);

  // Create .env.local
  const env = `SLEEKCMS_TOKEN=${token}
SLEEKCMS_API_URL=https://dev.sleekcms.com/latest`;

  await fsp.writeFile(path.join(dest, '.env.local'), env);

  // Create README.md
  const readme = `# ${appName}

Generated Next.js app from SleekCMS

## Getting Started

\`\`\`bash
npm install
npm run dev
\`\`\`

Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

## Environment Variables

- \`SLEEKCMS_TOKEN\`: Your SleekCMS API token
- \`SLEEKCMS_API_URL\`: Your SleekCMS API endpoint

## Pages

${pages.map(p => `- [${p.title}](${p.slug})`).join('\n')}`;

  await fsp.writeFile(path.join(dest, 'README.md'), readme);
}

async function main() {
  const cwd = process.cwd();
  const args = process.argv.slice(2);
  
  // Show beautiful header
  console.clear();
  console.log(chalk.cyan(boxen('🚀 SleekCMS Next.js Generator', { padding: 1, borderStyle: 'round', borderColor: 'cyan' })));
  console.log();
  
  let token = args[0] || null;
  let aiConfig = null;

  // If no token provided, ask interactively
  if (!token) {
    const { cmsToken } = await inquirer.prompt([
      {
        type: 'input',
        name: 'cmsToken',
        message: chalk.yellow('Enter your SleekCMS token:'),
        validate: (input) => {
          if (!input) return 'Token cannot be empty';
          if (!input.includes('-')) return 'Invalid token format (should be: env-siteId-apiKey)';
          return true;
        }
      }
    ]);
    token = cmsToken;
  }

  // Check for direct AI key flags from arguments
  const openaiKeyArg = args.find(arg => arg.startsWith('--openai-key='));
  if (openaiKeyArg) {
    aiConfig = {
      provider: 'openai',
      apiKey: openaiKeyArg.split('=')[1],
    };
  }

  const claudeKeyArg = args.find(arg => arg.startsWith('--claude-key='));
  if (claudeKeyArg) {
    aiConfig = {
      provider: 'claude',
      apiKey: claudeKeyArg.split('=')[1],
    };
  }

  const geminiKeyArg = args.find(arg => arg.startsWith('--gemini-key='));
  if (geminiKeyArg) {
    aiConfig = {
      provider: 'gemini',
      apiKey: geminiKeyArg.split('=')[1],
    };
  }

  // Interactive mode if no API key flag provided
  if (!aiConfig) {
    console.log();
    console.log(chalk.cyan.bold('🤖  Generation Method Selection'));
    console.log(chalk.gray('Use arrow keys ↑↓ to navigate, press Enter to select'));
    console.log();
    
    const choices = [
      { 
        name: chalk.green.bold('  ⚡ Default (Offline)') + chalk.gray(' - Fast, no API key needed'),
        value: 'default',
        short: 'Offline'
      },
      { 
        name: chalk.blue.bold('  📘 OpenAI (GPT-4)') + chalk.gray(' - Best quality, $0.03/1K tokens'),
        value: '1',
        short: 'OpenAI'
      },
      { 
        name: chalk.magenta.bold('  🧠 Claude (Anthropic)') + chalk.gray(' - Most cost-effective, $0.003/1K tokens'),
        value: '2',
        short: 'Claude'
      },
      { 
        name: chalk.yellow.bold('  ✨ Gemini (Google)') + chalk.gray(' - Free tier available'),
        value: '3',
        short: 'Gemini'
      }
    ];

    const { provider } = await inquirer.prompt([
      {
        type: 'list',
        name: 'provider',
        message: 'Select a generation method:',
        choices: choices,
        pageSize: 10,
        loop: false,
      }
    ]);

    if (provider === 'default') {
      aiConfig = null;
      console.log(chalk.green('✓ Using offline template generation'));
    } else if (provider === '1') {
      const { key } = await inquirer.prompt([
        {
          type: 'password',
          name: 'key',
          message: chalk.blue('Enter your OpenAI API key'),
          mask: '•',
        }
      ]);
      if (!key) {
        console.log(chalk.red('❌ API key is required'));
        process.exit(1);
      }
      aiConfig = { provider: 'openai', apiKey: key };
      console.log(chalk.green('✓ OpenAI GPT-4 selected'));
    } else if (provider === '2') {
      const { key } = await inquirer.prompt([
        {
          type: 'password',
          name: 'key',
          message: chalk.magenta('Enter your Claude API key'),
          mask: '•',
        }
      ]);
      if (!key) {
        console.log(chalk.red('❌ API key is required'));
        process.exit(1);
      }
      aiConfig = { provider: 'claude', apiKey: key };
      console.log(chalk.green('✓ Claude 3 selected'));
    } else if (provider === '3') {
      const { key } = await inquirer.prompt([
        {
          type: 'password',
          name: 'key',
          message: chalk.yellow('Enter your Gemini API key'),
          mask: '•',
        }
      ]);
      if (!key) {
        console.log(chalk.red('❌ API key is required'));
        process.exit(1);
      }
      aiConfig = { provider: 'gemini', apiKey: key };
      console.log(chalk.green('✓ Gemini selected'));
    }
    console.log();
  }

  const appName = `sleekcms-app-${Date.now()}`;
  const dest = path.resolve(cwd, appName);

  try {
    let spinner = ora(chalk.cyan('Fetching SleekCMS data...')).start();
    const cmsData = await fetchSleekCmsData(token);
    spinner.succeed(chalk.green('SleekCMS data fetched'));
    
    spinner = ora(chalk.cyan('Analyzing structure...')).start();
    const structure = inferStructure(cmsData);
    spinner.succeed(chalk.green(`Found ${structure.pages.length} page(s)`));
    
    console.log();
    if (aiConfig) {
      console.log(chalk.magenta(`✨ AI-powered generation: ${aiConfig.provider.toUpperCase()}`));
    } else {
      console.log(chalk.blue('📝 Template-based generation'));
    }
    console.log();
    
    spinner = ora(chalk.cyan('Creating Next.js app...')).start();
    await createNextApp(dest, appName, token, structure, aiConfig);
    spinner.succeed(chalk.green('Next.js app created'));
    
    console.log();
    console.log(chalk.green(boxen(`✅ Success! Your app is ready`, { padding: 1, borderStyle: 'round', borderColor: 'green' })));
    console.log();
    
    console.log(chalk.yellow('Next steps:'));
    console.log(chalk.white(`  cd ${path.relative(cwd, dest)}`));
    console.log(chalk.white('  npm install'));
    console.log(chalk.white('  npm run dev'));
    console.log();
    console.log(chalk.blue('📖 Open http://localhost:3000 to see your app'));
    console.log();
    
    if (aiConfig) {
      console.log(chalk.magenta(`🎨 Components generated with ${aiConfig.provider.toUpperCase()}`));
    }
  } catch (err) {
    console.log();
    console.log(chalk.red(boxen(`❌ Error: ${err.message}`, { padding: 1, borderStyle: 'round', borderColor: 'red' })));
    
    if (err.message.includes('api') || err.message.includes('key')) {
      console.log(chalk.yellow('💡 Check your API key and try again'));
    }
    console.log();
    process.exit(1);
  }
}

main();
