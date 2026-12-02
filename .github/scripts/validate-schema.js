// Validates JSON files against a draft-07 JSON schema with ajv and ajv-formats.
// Replaces ajv-cli, which is no longer maintained and pulled in deprecated
// packages. Usage: node .github/scripts/validate-schema.js <schema> <file>...
// Prints "<file> valid" or "<file> invalid" plus one error per line, and exits
// with 1 if any file is invalid.
const fs = require('fs');
// The default Ajv class implements draft-07, which both schemas declare
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const [schemaPath, ...files] = process.argv.slice(2);
if (!schemaPath || files.length === 0) {
    console.error('Usage: validate-schema.js <schema> <file>...');
    process.exit(2);
}

const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validate = ajv.compile(JSON.parse(fs.readFileSync(schemaPath, 'utf8')));

let failed = false;
for (const file of files) {
    let data;
    try {
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
        console.log(`${file} invalid`);
        console.log(`  ${err.message}`);
        failed = true;
        continue;
    }
    if (validate(data)) {
        console.log(`${file} valid`);
    } else {
        console.log(`${file} invalid`);
        for (const e of validate.errors) {
            console.log(`  ${e.instancePath || '/'} ${e.message}`);
        }
        failed = true;
    }
}
process.exit(failed ? 1 : 0);
