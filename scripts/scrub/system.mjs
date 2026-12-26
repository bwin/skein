// The fields of a system message that depend on the story, by subtype.
import { agentTokens, progressTokens } from './numbers.mjs';
import { initLists } from './setup.mjs';

export function createSystem({ story, session, toolOf, taskFile, fields, progress, notice }) {
  let thoughts = 0;
  function system(event) {
    if (event.subtype === 'init') return initLists(event, story.projectSettingsOnly);
    if (event.subtype === 'thinking_tokens') return { estimated_tokens: 100 * (thoughts += 1), estimated_tokens_delta: 100 };
    if (event.subtype === 'background_tasks_changed') {
      return { tasks: event.tasks.map((task) => ({ ...fields({ ...task, description: null }), description: toolOf(taskTool(task.task_id)).input.description })) };
    }
    if (event.subtype === 'permission_denied') {
      const { result } = toolOf(event.tool_use_id);
      return { message: result, ...(event.decision_reason ? { decision_reason: result } : {}) };
    }
    if (event.subtype === 'task_started') {
      const { description, prompt } = toolOf(event.tool_use_id).input;
      return { description, ...(event.prompt ? { prompt } : {}) };
    }
    if (event.subtype === 'task_progress') {
      return { description: progress(event), usage: { ...fields({ ...event.usage, total_tokens: null }), total_tokens: progressTokens(event.usage.tool_uses) } };
    }
    if (event.subtype === 'task_notification') {
      const { usage } = event;
      return {
        output_file: event.output_file && taskFile(event.task_id), summary: notice(event),
        ...(usage ? { usage: { ...fields({ ...usage, total_tokens: null }), total_tokens: agentTokens(usage.tool_uses) } } : {}),
      };
    }
    return {};
  }
  const taskTool = (id) => session.tasks.get(id);
  return system;
}
