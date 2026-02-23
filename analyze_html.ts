
import fs from 'fs';

const html = fs.readFileSync('uc_body.html', 'utf8');
const regex = />\s*(Login|Log in)\s*</gi;
let match;

while ((match = regex.exec(html)) !== null) {
    console.log(`Found '${match[1]}' at index ${match.index}`);
    const start = Math.max(0, match.index - 100);
    const end = Math.min(html.length, match.index + 100);
    console.log(html.substring(start, end));
    console.log('---');
}

// Also search for "icon-log-in"
const iconRegex = /icon-log-in/gi;
while ((match = iconRegex.exec(html)) !== null) {
    console.log(`Found 'icon-log-in' at index ${match.index}`);
    const start = Math.max(0, match.index - 100);
    const end = Math.min(html.length, match.index + 100);
    console.log(html.substring(start, end));
    console.log('---');
}
