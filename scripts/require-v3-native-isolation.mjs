// Fail closed until app identity, native data paths, OAuth, updater and release
// configuration are verified independently of the original TODO project.
console.error('TODO-V3 native launch/build disabled: independent native identity and data paths have not been validated.');
process.exitCode=1;
