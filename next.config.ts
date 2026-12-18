import type {NextConfig} from 'next'
const config: NextConfig = {
  distDir: process.env.NEXT_TEST_DIST || '.next',
  // Use the supported compiler API; CLI child-process output is empty here.
  experimental: {useTypeScriptCli: false},
}
export default config
