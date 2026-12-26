import type { Plugin } from 'vite'

export interface SessionsPluginOptions {
  claudeBin?: string
  defaultCwd?: string
  projectsDir?: string
}

export declare function sessionsPlugin(options?: SessionsPluginOptions): Plugin
export default sessionsPlugin
