import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

export default createConfigForNuxt({ features: { stylistic: true } })
  .append({ rules: { '@typescript-eslint/no-explicit-any': 'off', 'no-undef': 'off' } })
  .append({ ignores: ['.output/**', '.nuxt/**', '.data/**', 'node_modules/**', 'sample_data/exports/**', 'sample_data/company_files/**', 'installer/stage/**'] })
