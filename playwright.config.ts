import {defineConfig,devices} from '@playwright/test'
export default defineConfig({
 testDir:'./tests/e2e',fullyParallel:false,workers:1,timeout:45000,
 use:{baseURL:'http://127.0.0.1:3100',trace:'retain-on-failure'},
 projects:[{name:'desktop',use:{...devices['Desktop Chrome']}},{name:'mobile',use:{...devices['Pixel 7']}}],
 webServer:{env:{NEXT_TEST_DIST:'.next-e2e'},command:'npm run dev -- --port 3100 --hostname 127.0.0.1',url:'http://127.0.0.1:3100',reuseExistingServer:false,timeout:120000},
})
