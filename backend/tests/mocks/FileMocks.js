// Jest is available globally in test environment
const path = require('path');

class FileMocks {
  static createMockFs() {
    return {
      readFile: jest.fn(),
      writeFile: jest.fn(),
      appendFile: jest.fn(),
      unlink: jest.fn(),
      mkdir: jest.fn(),
      rmdir: jest.fn(),
      stat: jest.fn(),
      exists: jest.fn(),
      access: jest.fn(),
      readdir: jest.fn(),
      createReadStream: jest.fn(),
      createWriteStream: jest.fn(),
      
      // Synchronous versions
      readFileSync: jest.fn(),
      writeFileSync: jest.fn(),
      existsSync: jest.fn(),
      statSync: jest.fn(),
      readdirSync: jest.fn(),
      mkdirSync: jest.fn()
    };
  }
  
  static createMockPath() {
    return {
      join: jest.fn().mockImplementation((...args) => path.join(...args)),
      resolve: jest.fn().mockImplementation((...args) => path.resolve(...args)),
      dirname: jest.fn().mockImplementation((p) => path.dirname(p)),
      basename: jest.fn().mockImplementation((p, ext) => path.basename(p, ext)),
      extname: jest.fn().mockImplementation((p) => path.extname(p)),
      parse: jest.fn().mockImplementation((p) => path.parse(p)),
      format: jest.fn().mockImplementation((obj) => path.format(obj)),
      isAbsolute: jest.fn().mockImplementation((p) => path.isAbsolute(p)),
      relative: jest.fn().mockImplementation((from, to) => path.relative(from, to)),
      sep: path.sep,
      delimiter: path.delimiter
    };
  }
  
  static createMockMulter() {
    const mockFile = {
      fieldname: 'file',
      originalname: 'test-document.pdf',
      encoding: '7bit',
      mimetype: 'application/pdf',
      destination: '/tmp/uploads',
      filename: 'test-document-123.pdf',
      path: '/tmp/uploads/test-document-123.pdf',
      size: 1024000,
      buffer: Buffer.from('mock file content')
    };
    
    return {
      single: jest.fn().mockImplementation((fieldName) => {
        return (req, res, next) => {
          req.file = mockFile;
          next();
        };
      }),
      array: jest.fn().mockImplementation((fieldName, maxCount) => {
        return (req, res, next) => {
          req.files = [mockFile];
          next();
        };
      }),
      fields: jest.fn().mockImplementation((fields) => {
        return (req, res, next) => {
          req.files = { [fields[0].name]: [mockFile] };
          next();
        };
      }),
      none: jest.fn().mockImplementation(() => {
        return (req, res, next) => {
          next();
        };
      }),
      any: jest.fn().mockImplementation(() => {
        return (req, res, next) => {
          req.files = [mockFile];
          next();
        };
      }),
      memoryStorage: jest.fn().mockReturnValue({}),
      diskStorage: jest.fn().mockReturnValue({})
    };
  }
  
  static setupSuccessfulFsMocks(mockFs, files = {}) {
    // File reading
    mockFs.readFile.mockImplementation((filePath, options, callback) => {
      if (typeof options === 'function') {
        callback = options;
        options = {};
      }
      
      const content = files[filePath];
      if (content !== undefined) {
        callback(null, content);
      } else {
        callback(new Error(`ENOENT: no such file or directory, open '${filePath}'`));
      }
    });
    
    mockFs.readFileSync.mockImplementation((filePath, options) => {
      const content = files[filePath];
      if (content !== undefined) {
        return content;
      }
      throw new Error(`ENOENT: no such file or directory, open '${filePath}'`);
    });
    
    // File writing
    mockFs.writeFile.mockImplementation((filePath, data, options, callback) => {
      if (typeof options === 'function') {
        callback = options;
      }
      files[filePath] = data;
      callback(null);
    });
    
    mockFs.writeFileSync.mockImplementation((filePath, data, options) => {
      files[filePath] = data;
    });
    
    // File existence
    mockFs.exists.mockImplementation((filePath, callback) => {
      callback(filePath in files);
    });
    
    mockFs.existsSync.mockImplementation((filePath) => {
      return filePath in files;
    });
    
    // File stats
    mockFs.stat.mockImplementation((filePath, callback) => {
      if (filePath in files) {
        const content = files[filePath];
        const stats = {
          isFile: () => true,
          isDirectory: () => false,
          size: typeof content === 'string' ? content.length : content.byteLength || 0,
          mtime: new Date(),
          ctime: new Date(),
          atime: new Date()
        };
        callback(null, stats);
      } else {
        callback(new Error(`ENOENT: no such file or directory, stat '${filePath}'`));
      }
    });
    
    // Directory operations
    mockFs.mkdir.mockImplementation((dirPath, options, callback) => {
      if (typeof options === 'function') {
        callback = options;
      }
      callback(null);
    });
    
    mockFs.readdir.mockImplementation((dirPath, callback) => {
      const dirFiles = Object.keys(files)
        .filter(filePath => filePath.startsWith(dirPath))
        .map(filePath => path.basename(filePath));
      callback(null, dirFiles);
    });
    
    // File deletion
    mockFs.unlink.mockImplementation((filePath, callback) => {
      if (filePath in files) {
        delete files[filePath];
        callback(null);
      } else {
        callback(new Error(`ENOENT: no such file or directory, unlink '${filePath}'`));
      }
    });
  }
  
  static setupFailingFsMocks(mockFs, error = new Error('File system error')) {
    mockFs.readFile.mockImplementation((filePath, options, callback) => {
      if (typeof options === 'function') {
        callback = options;
      }
      callback(error);
    });
    
    mockFs.writeFile.mockImplementation((filePath, data, options, callback) => {
      if (typeof options === 'function') {
        callback = options;
      }
      callback(error);
    });
    
    mockFs.stat.mockImplementation((filePath, callback) => {
      callback(error);
    });
  }
  
  static createMockStream() {
    const EventEmitter = require('events');
    
    class MockStream extends EventEmitter {
      constructor() {
        super();
        this.readable = true;
        this.writable = true;
        this.destroyed = false;
      }
      
      read() {
        return null;
      }
      
      write(chunk, encoding, callback) {
        if (typeof encoding === 'function') {
          callback = encoding;
        }
        if (callback) callback();
        return true;
      }
      
      end(chunk, encoding, callback) {
        if (chunk) {
          this.write(chunk, encoding);
        }
        if (typeof encoding === 'function') {
          callback = encoding;
        }
        if (callback) callback();
        this.emit('finish');
      }
      
      destroy() {
        this.destroyed = true;
        this.emit('close');
      }
      
      pipe(destination) {
        return destination;
      }
    }
    
    return new MockStream();
  }
  
  // Helper methods for common test scenarios
  static mockFileUpload(mockMulter, fileData = {}) {
    const mockFile = {
      fieldname: 'file',
      originalname: fileData.originalname || 'test-file.pdf',
      encoding: '7bit',
      mimetype: fileData.mimetype || 'application/pdf',
      destination: '/tmp/uploads',
      filename: fileData.filename || 'test-file-123.pdf',
      path: fileData.path || '/tmp/uploads/test-file-123.pdf',
      size: fileData.size || 1024000,
      buffer: Buffer.from(fileData.content || 'mock file content')
    };
    
    mockMulter.single.mockImplementation(() => {
      return (req, res, next) => {
        req.file = mockFile;
        next();
      };
    });
    
    return mockFile;
  }
  
  static mockDirectoryStructure(mockFs, structure = {}) {
    const files = {};
    
    function addToFiles(obj, basePath = '') {
      Object.keys(obj).forEach(key => {
        const fullPath = path.join(basePath, key);
        if (typeof obj[key] === 'string') {
          files[fullPath] = obj[key];
        } else if (typeof obj[key] === 'object') {
          addToFiles(obj[key], fullPath);
        }
      });
    }
    
    addToFiles(structure);
    this.setupSuccessfulFsMocks(mockFs, files);
    
    return files;
  }
}

module.exports = FileMocks;