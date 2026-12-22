const { File } = require('node:buffer');

globalThis.File ??= File;
