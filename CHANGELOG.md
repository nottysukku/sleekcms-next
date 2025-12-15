# Changelog

## [0.3.0] - 2025-12-13

### ✨ Major UI/UX Improvements
- **Interactive Keyboard CLI**: Run `npx sleekcms-next` with NO arguments for a beautiful interactive experience
- **Arrow Key Navigation**: Use ↑↓ arrow keys to select generation method (like create-react-app and Vite!)
- **Colorful Output**: Enhanced with chalk colors, spinners (ora), and fancy boxes (boxen)
- **Interactive Prompts**: Beautiful password inputs for API keys with masking
- **Generation Methods**:
  - ⚡ Default (Offline) - No API key needed
  - 📘 OpenAI (GPT-4) - $0.03/1K tokens
  - 🧠 Claude (Anthropic) - $0.003/1K tokens (most cost-effective)
  - ✨ Gemini (Google) - Free tier available

### 🎨 New Dependencies
- `chalk` - Colorful terminal output
- `ora` - Beautiful spinners
- `boxen` - Fancy boxes around text
- `inquirer` - Interactive keyboard prompts

### 🔄 Better User Flow
- Token input validation in interactive mode
- Clear visual feedback for selections
- Progress spinners during app generation
- Success/error boxes with helpful messages

## [0.2.1] - 2025-12-13

### 🐛 Bug Fixes

- **Critical Fix**: Corrected Authorization header format to use full token instead of Bearer prefix
- Resolves "Invalid dev_token / WHERE parameter has invalid undefined value" errors
- Now properly authenticates with SleekCMS API endpoints

## [0.2.0] - 2025-12-13

### 🚀 Major Features

#### AI-Powered Code Generation
- **OpenAI GPT-4 Integration**: Now supports intelligent, contextually aware component generation
- **Optional Feature**: Use `--openai-key` flag or set `OPENAI_API_KEY` environment variable
- **Fallback System**: Automatically falls back to template-based generation if AI fails or is not configured
- **Better UX**: AI generates more creative, context-appropriate components

### ✨ New Features

- Added `--openai-key=YOUR_KEY` CLI option for AI generation
- Added `--ai` flag to use environment variable for OpenAI key
- Enhanced error messages with helpful tips
- Progress indicators during AI component generation
- Smart detection of when to use AI vs template-based generation

### 📦 Dependencies

- Added `openai@^4.0.0` for GPT-4 integration

### 🎨 Improvements

- More detailed CLI usage instructions
- Better error handling for OpenAI API failures
- Graceful degradation when AI is unavailable
- Cost and speed comparison in documentation

### 📚 Documentation

- Updated README with AI usage examples
- Added comparison table: Template vs AI generation
- Documented cost implications of AI mode
- Added troubleshooting tips

### 🔧 Technical Details

**AI Prompt Engineering**:
- Instructs GPT-4 to generate Next.js components with 'use client' directive
- Enforces Tailwind CSS styling
- Requests responsive, mobile-first design
- Ensures proper React component structure
- Handles product grids, HTML content, lists, and images

**Fallback Mechanism**:
- If no OpenAI key provided → template generation
- If OpenAI API fails → template generation with warning
- If OpenAI package missing → template generation

### 💡 Usage Examples

```bash
# Template-based (fast, free)
npx sleekcms-next dev-mysite-abc123

# AI-powered (better quality, uses OpenAI credits)
npx sleekcms-next dev-mysite-abc123 --openai-key=sk-proj-...

# AI-powered with env variable
export OPENAI_API_KEY=sk-proj-...
npx sleekcms-next dev-mysite-abc123 --ai
```

---

## [0.1.0] - 2025-12-12

### 🎉 Initial Release

- Token-based CLI for Next.js app generation
- SleekCMS API integration
- Smart structure inference
- Template-based component generation
- TypeScript support
- Tailwind CSS configuration
- Responsive layouts
- Product card grids
- HTML content rendering
- List styling
- Image components
