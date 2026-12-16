export default [{
  files:['**/*.{js,mjs,jsx}'],
  languageOptions:{ecmaVersion:'latest',sourceType:'module',parserOptions:{ecmaFeatures:{jsx:true}}},
  rules:{'no-unreachable':'error','no-constant-binary-expression':'error','no-dupe-keys':'error','no-duplicate-imports':'error','no-empty-pattern':'error','no-fallthrough':'error','no-invalid-regexp':'error'}
}];
