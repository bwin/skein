// Local ESLint plugin "skein": one rule per maintainability rule of AGENTS.md
// ("Single sources", "Props describe data and capability", "No test paths in
// production components", "No native tooltips"). Each rule is a list of esquery
// selectors; a match is reported with the rule's message. Which files a rule
// applies to is set in eslint.config.mjs (`files` / `ignores`), so the scope of
// every rule is written down in one place.
//
// Why not `no-restricted-syntax`: ESLint keeps only the last configuration of a
// rule name for a file, so a rule restricting different things in different
// folders would need one hand-merged list per folder. One rule name per
// restriction scopes cleanly.
//
// Existing violations are listed per file in baselines/lint-rules.json and
// handled by scripts/check-eslint.mjs; these rules themselves are plain errors.

const STATUS_TYPES = '/^(SessionStatus|TaskStatus)$/'
const IDENTITY_PROPS = '/^(mode|isDraft|isSubagent|isBranch|kind|variant|density)$/'
const OVERRIDE_PROPS = '/Override$/'
const URL_FLAGS = '/^(storybook|mock)$/'

/**
 * A prop declared by name: in a `...Props` interface or type alias, or in the type
 * literal written on a component's destructured parameter. (A props type with
 * another name is not seen; the reviewer still applies the rule to it.)
 */
const declaredProp = (name) => [
  `TSInterfaceDeclaration[id.name=/Props$/] TSPropertySignature[key.name=${name}]`,
  `TSTypeAliasDeclaration[id.name=/Props$/] TSPropertySignature[key.name=${name}]`,
  `:function > ObjectPattern > TSTypeAnnotation > TSTypeLiteral > TSPropertySignature[key.name=${name}]`,
]

export const RULES = {
  'no-status-record': {
    message:
      'Status words and tones live in src/status.ts. Do not declare a Record or mapped type keyed by SessionStatus or TaskStatus here.',
    selectors: [
      `TSTypeReference[typeName.name='Record'] > TSTypeParameterInstantiation > TSTypeReference:first-child[typeName.name=${STATUS_TYPES}]`,
      `TSMappedType[constraint.typeName.name=${STATUS_TYPES}]`,
    ],
  },
  'no-inline-number-format': {
    message:
      'Numbers, durations, sizes and dates are formatted in src/format.ts. Do not call toFixed, toLocaleString or Intl.*Format in a component.',
    selectors: [
      "CallExpression[callee.property.name=/^(toFixed|toLocaleString)$/]",
      "NewExpression[callee.object.name='Intl'][callee.property.name=/Format$/]",
      "CallExpression[callee.object.name='Intl'][callee.property.name=/Format$/]",
    ],
  },
  'no-inline-svg': {
    message:
      'Icons live in components/ui/icons.tsx. An inline <svg> is allowed only for the context ring (ContextStatus) and the loader mark (SessionLoader).',
    selectors: ["JSXOpeningElement[name.name='svg']"],
  },
  'no-document-overlay-listener': {
    message:
      "A component does not listen for document 'pointerdown' or 'keydown'. Use usePopover, useOutsidePress or the overlay registry in src/ui/.",
    selectors: [
      "CallExpression[callee.object.name='document'][callee.property.name='addEventListener'][arguments.0.value=/^(pointerdown|keydown)$/]",
    ],
  },
  'no-window-key-listener': {
    message: "Window-level keys are registered in src/hotkeys.ts. Do not call window.addEventListener('key…') elsewhere.",
    selectors: [
      "CallExpression[callee.object.name='window'][callee.property.name='addEventListener'][arguments.0.value=/^key/]",
    ],
  },
  'no-direct-storage': {
    message: 'localStorage and sessionStorage are read and written only in src/storage.ts.',
    selectors: ['Identifier[name=/^(localStorage|sessionStorage)$/]'],
  },
  'no-identity-prop': {
    message:
      'Props describe data and capability, never identity: no mode, isDraft, isSubagent, isBranch, kind, variant or density prop outside components/ui/.',
    selectors: declaredProp(IDENTITY_PROPS),
  },
  'no-override-prop': {
    message: 'Production code takes no *Override prop; stories and mocks seed the real stores.',
    selectors: [
      ...declaredProp(OVERRIDE_PROPS),
      `JSXAttribute[name.name=${OVERRIDE_PROPS}]`,
    ],
  },
  'no-test-mode-url': {
    message:
      "Production code does not read 'storybook' or 'mock' from the URL; only src/main.tsx does.",
    selectors: [
      `CallExpression[callee.property.name=/^(get|has)$/][arguments.0.value=${URL_FLAGS}]`,
    ],
  },
  'no-native-title': {
    message:
      'No native tooltips: do not set a title attribute or property. Use the shared Tooltip component and an aria-label.',
    selectors: [
      "JSXOpeningElement[name.type='JSXIdentifier'][name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
      "AssignmentExpression[left.type='MemberExpression'][left.property.name='title']:not([left.object.name='document'])",
      "CallExpression[callee.property.name='setAttribute'][arguments.0.value='title']",
    ],
  },
}

function makeRule(rule) {
  return {
    meta: { type: 'problem', schema: [], messages: { restricted: rule.message } },
    create(context) {
      const handlers = {}
      for (const selector of rule.selectors) {
        handlers[selector] = (node) => context.report({ node, messageId: 'restricted' })
      }
      return handlers
    },
  }
}

export default {
  meta: { name: 'skein' },
  rules: Object.fromEntries(Object.entries(RULES).map(([id, rule]) => [id, makeRule(rule)])),
}
