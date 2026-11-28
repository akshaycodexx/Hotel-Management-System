import fs from 'node:fs';
import path from 'node:path';

// Exclude these specific folders
const EXCLUDE = ['node_modules', '.git', 'dist','vendor'];

function generateTree(dir, prefix = '') {
    let treeStr = '';
    // Use fs.readdirSync to get files, filtering out excluded ones
    const files = fs.readdirSync(dir).filter(f => !EXCLUDE.includes(f));

    files.forEach((file, index) => {
        const fullPath = path.join(dir, file);
        const isLast = index === files.length - 1;
        const stats = fs.statSync(fullPath);

        treeStr += `${prefix}${isLast ? '└── ' : '├── '}${file}\n`;

        if (stats.isDirectory()) {
            treeStr += generateTree(fullPath, prefix + (isLast ? '    ' : '│   '));
        }
    });
    return treeStr;
}

const output = generateTree('./');
fs.writeFileSync('folder-structure.txt', output);
console.log('Clean folder structure saved to folder-structure.txt');