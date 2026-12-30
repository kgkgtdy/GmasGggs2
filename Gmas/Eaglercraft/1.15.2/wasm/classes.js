if (typeof window === "undefined") self.window = self;
"use strict";
(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // src/main/js/wasm-gc-runtime/runtime.ts
  var globalsCache = /* @__PURE__ */ new Map();
  var exceptionFrameRegex = /.+:wasm-function\[[0-9]+]:0x([0-9a-f]+).*/;
  function getGlobalName(name) {
    let result = globalsCache.get(name);
    if (typeof result === "undefined") {
      result = new Function("return " + name + ";");
      globalsCache.set(name, result);
    }
    return result();
  }
  function setGlobalName(name, value) {
    new Function("value", name + " = value;")(value);
  }
  function defaults(imports, userExports, stringBuiltins, onExit) {
    const context = {
      exports: null,
      userExports,
      stackDeobfuscator: null,
      killedWithCode: null,
      onExit: onExit ?? null
    };
    if (!stringBuiltins) {
      stringImports(imports);
    }
    dateImports(imports);
    consoleImports(imports);
    coreImports(imports, context);
    asyncImports(imports, context);
    jsoImports(imports, context, stringBuiltins);
    imports.teavmMath = Math;
    return {
      supplyExports(exports) {
        context.exports = exports;
      },
      supplyStackDeobfuscator(deobfuscator) {
        context.stackDeobfuscator = deobfuscator;
      },
      get killedWithCode() {
        return context.killedWithCode;
      }
    };
  }
  var javaExceptionSymbol = /* @__PURE__ */ Symbol("javaException");
  var ExitError = class extends Error {
    exitCode;
    constructor(exitCode) {
      super("TeaVM module was terminated with exit code " + exitCode);
      this.name = "TeaVMExitError";
      this.exitCode = exitCode;
    }
  };
  function terminatedError(context) {
    return new ExitError(context.killedWithCode);
  }
  function checkAlive(context) {
    if (context.killedWithCode !== null) {
      throw terminatedError(context);
    }
  }
  var JavaError = class extends Error {
    #context;
    [javaExceptionSymbol];
    constructor(context, javaException) {
      super();
      this.#context = context;
      this[javaExceptionSymbol] = javaException;
      context.exports["teavm.setJsException"](javaException, this);
    }
    get message() {
      if (this.#context.killedWithCode !== null) {
        return "(could not fetch message, module was terminated)";
      }
      const exceptionMessage = this.#context.exports["teavm.exceptionMessage"];
      const stringToJs = this.#context.exports["teavm.stringToJs"];
      if (typeof exceptionMessage === "function" && typeof stringToJs === "function") {
        const msg = exceptionMessage(this[javaExceptionSymbol]);
        if (msg != null) {
          return stringToJs(msg);
        }
      }
      return "(could not fetch message)";
    }
  };
  function stringImports(imports) {
    imports["wasm:js-string"] = {
      fromCharCode: (code) => String.fromCharCode(code),
      fromCharCodeArray: () => {
        throw new Error("Not supported");
      },
      intoCharCodeArray: () => {
        throw new Error("Not supported");
      },
      concat: (first, second) => first + second,
      charCodeAt: (string, index) => string.charCodeAt(index),
      length: (s) => s.length,
      substring: (s, start, end) => s.substring(start, end)
    };
  }
  function dateImports(imports) {
    imports.teavmDate = {
      currentTimeMillis: () => (/* @__PURE__ */ new Date()).getTime(),
      dateToString: (timestamp) => new Date(timestamp).toString(),
      getYear: (timestamp) => new Date(timestamp).getFullYear(),
      setYear(timestamp, year) {
        const date = new Date(timestamp);
        date.setFullYear(year);
        return date.getTime();
      },
      getMonth: (timestamp) => new Date(timestamp).getMonth(),
      setMonth(timestamp, month) {
        const date = new Date(timestamp);
        date.setMonth(month);
        return date.getTime();
      },
      getDate: (timestamp) => new Date(timestamp).getDate(),
      setDate(timestamp, value) {
        const date = new Date(timestamp);
        date.setDate(value);
        return date.getTime();
      },
      create: (year, month, date, hrs, min, sec) => new Date(year, month, date, hrs, min, sec).getTime(),
      createFromUTC: (year, month, date, hrs, min, sec) => Date.UTC(year, month, date, hrs, min, sec)
    };
  }
  function consoleImports(imports) {
    let stderr = "";
    let stdout = "";
    imports.teavmConsole = {
      putcharStderr(c) {
        if (c === 10) {
          console.error(stderr);
          stderr = "";
        } else {
          stderr += String.fromCharCode(c);
        }
      },
      putcharStdout(c) {
        if (c === 10) {
          console.log(stdout);
          stdout = "";
        } else {
          stdout += String.fromCharCode(c);
        }
      }
    };
  }
  function align(address, shift) {
    return (address - 1 >> shift) + 1 << shift;
  }
  async function linkImports(imports, options, module, emscriptenModules) {
    const memoryOptions = options.memory ?? {};
    const memDefaults = module ? getMemoryDefaults(module) : {};
    let memoryInstance = memoryOptions.external;
    const stackSize = options.stack ?? 2 * (1 << 20);
    let ptr = memDefaults.dataSize ?? 0;
    let tablePtr = 0;
    for (const emscriptenModule of emscriptenModules) {
      const dylinkInfo = extractDylinkInfo(emscriptenModule.wasmModule);
      const memSize = dylinkInfo.memorySize ?? 0;
      const memAlign = dylinkInfo.memoryAlignment ?? 1;
      const tableSize = dylinkInfo.tableSize ?? 0;
      const tableAlign = dylinkInfo.tableAlignment ?? 1;
      if (memSize > 0) {
        ptr = align(ptr, memAlign);
        emscriptenModule.memoryOffset = ptr;
        ptr += memSize;
      }
      if (tableSize > 0) {
        tablePtr = align(tablePtr, tableAlign);
        emscriptenModule.tableOffset = tablePtr;
        tablePtr += tableSize;
      }
    }
    let stackPtr = -1;
    let stackLow = -1;
    let stackHigh = -1;
    if (emscriptenModules.length > 0) {
      ptr = align(ptr, 4);
      stackPtr = ptr;
      stackLow = ptr;
      ptr += stackSize;
      ptr = align(ptr, 4);
      stackHigh = ptr;
    }
    let maxSize = memoryOptions.maxSize;
    ptr = align(ptr, 8);
    const heapOffset = ptr;
    if (!memoryInstance) {
      const minSize = memDefaults.min ?? 0;
      ptr += minSize;
      ptr = Math.max(ptr, memoryOptions.minSize ?? 0);
      const shared = memoryOptions.shared ?? memDefaults.shared ?? false;
      maxSize ??= (1 << 31) - 1 | 0;
      const initialPages = Math.max(minSize, emscriptenModules.length === 0 ? 1 : 256);
      const maxPages = shared ? initialPages : (maxSize - 1 >> 16) + 1;
      memoryInstance = new WebAssembly.Memory({
        shared,
        initial: initialPages,
        maximum: maxPages
      });
    }
    const tableInstance = tablePtr > 0 ? new WebAssembly.Table({ initial: tablePtr, element: "anyfunc" }) : null;
    imports.env = { memory: memoryInstance };
    imports.teavmMemory = {
      linearMemory() {
        return memoryInstance.buffer;
      },
      notifyHeapResized: memoryOptions.onResize ?? function() {
      },
      heapOffset: new WebAssembly.Global({ value: "i32", mutable: false }, heapOffset),
      maxSize: new WebAssembly.Global({ value: "i32", mutable: false }, maxSize)
    };
    const allocator = { malloc: null, free: null, realloc: null };
    await Promise.all(emscriptenModules.map(async ({ name, wasmModule, jsLoader, tableOffset, memoryOffset }) => {
      const loadedEmscripten = await jsLoader({
        wasmMemory: memoryInstance,
        instantiateWasm(emscriptenImports, successCallback) {
          emscriptenImports.env = {
            memory: memoryInstance,
            malloc: (size) => allocator.malloc(size),
            free: (p) => allocator.free(p),
            realloc: (p, newSize) => allocator.realloc(p, newSize),
            __indirect_function_table: tableInstance,
            __memory_base: new WebAssembly.Global({ value: "i32", mutable: false }, memoryOffset ?? 0),
            __table_base: new WebAssembly.Global({ value: "i32", mutable: false }, tableOffset ?? 0),
            __stack_pointer: new WebAssembly.Global({ value: "i32", mutable: true }, stackPtr)
          };
          emscriptenImports["GOT.mem"] = {
            __stack_low: new WebAssembly.Global({ value: "i32", mutable: true }, stackLow),
            __stack_high: new WebAssembly.Global({ value: "i32", mutable: true }, stackHigh)
          };
          WebAssembly.instantiate(wasmModule, emscriptenImports).then(successCallback);
        }
      });
      const importObj = {};
      for (const { name: exportName, kind: exportKind } of WebAssembly.Module.exports(wasmModule)) {
        if (exportKind === "function") {
          const fn = loadedEmscripten["_" + exportName];
          if (typeof fn === "function") {
            importObj[exportName] = fn;
          }
        }
      }
      imports[name] = importObj;
    }));
    return allocator;
  }
  var ReaderHelper = class {
    ptr = 0;
    array;
    constructor(array) {
      this.array = array;
    }
    readVarInt() {
      let result = 0;
      let shift = 0;
      while (true) {
        const b = this.array[this.ptr++];
        result |= (b & 127) << shift;
        if ((b & 128) === 0) {
          return result;
        }
        shift += 7;
      }
    }
  };
  function extractDylinkInfo(module) {
    const sections = WebAssembly.Module.customSections(module, "dylink.0");
    if (sections.length !== 1) {
      return {};
    }
    const section = new ReaderHelper(new Int8Array(sections[0]));
    const dylinkInfo = {};
    while (section.ptr < section.array.length) {
      const subsectionType = section.array[section.ptr++];
      const nextSubsection = section.ptr + section.readVarInt();
      switch (subsectionType) {
        case 1:
          dylinkInfo.memorySize = section.readVarInt();
          dylinkInfo.memoryAlignment = section.readVarInt();
          dylinkInfo.tableSize = section.readVarInt();
          dylinkInfo.tableAlignment = section.readVarInt();
          break;
      }
      section.ptr = nextSubsection;
    }
    return dylinkInfo;
  }
  function coreImports(imports, context) {
    const finalizationRegistry = new FinalizationRegistry((heldValue) => {
      if (context.killedWithCode !== null) {
        return;
      }
      const ref = heldValue.ref.deref();
      const report = context.exports["teavm.reportGarbageCollectedValue"];
      if (ref !== void 0 && typeof report !== "undefined") {
        report(heldValue.queue, ref);
      }
    });
    const referenceRegistry = new FinalizationRegistry((token) => {
      finalizationRegistry.unregister(token);
    });
    const stringFinalizationRegistry = new FinalizationRegistry((heldValue) => {
      if (context.killedWithCode !== null) {
        return;
      }
      const report = context.exports?.["teavm.reportGarbageCollectedString"];
      if (typeof report === "function") {
        report(heldValue);
      }
    });
    imports.teavm = {
      createWeakRef(value, ref, queue) {
        const weakRef = new WeakRef(value);
        if (queue !== null) {
          finalizationRegistry.register(value, { ref: new WeakRef(ref), queue }, weakRef);
          referenceRegistry.register(ref, weakRef, weakRef);
        }
        return weakRef;
      },
      clearWeakRef(weakRef) {
        if (weakRef !== null) {
          finalizationRegistry.unregister(weakRef);
          referenceRegistry.unregister(weakRef);
        }
      },
      deref: (weakRef) => {
        const result = weakRef.deref();
        return result !== void 0 ? result : null;
      },
      createStringWeakRef(value, heldValue) {
        stringFinalizationRegistry.register(value, heldValue);
        return new WeakRef(value);
      },
      stringDeref: (weakRef) => weakRef.deref(),
      takeStackTrace(exceptionClassName) {
        const stack = new Error().stack ?? "";
        const addresses = [];
        for (const line of stack.split("\n")) {
          const match = exceptionFrameRegex.exec(line);
          if (match !== null && match.length >= 2) {
            addresses.push(parseInt(match[1], 16));
          }
        }
        return {
          getStack() {
            let result;
            if (context.stackDeobfuscator) {
              try {
                result = context.stackDeobfuscator(addresses);
              } catch (e) {
                console.warn("Could not deobfuscate stack", e);
              }
            }
            if (!result) {
              result = addresses.map((address) => ({
                className: "java.lang.Throwable$FakeClass",
                method: "fakeMethod",
                file: "Throwable.java",
                line: address
              }));
            } else if (exceptionClassName !== null) {
              if (result.length > 0 && result[0].className === "java.lang.Throwable" && result[0].method === "fillInStackTrace") {
                result.shift();
              }
              let foundIndex = -1;
              for (let i = 0; i < result.length; ++i) {
                if (result[i].method !== "<init>") {
                  break;
                }
                if (result[i].className === exceptionClassName) {
                  foundIndex = i + 1;
                  break;
                }
              }
              if (foundIndex >= 0) {
                result.splice(0, foundIndex);
              }
            }
            return result;
          }
        };
      },
      decorateException(javaException) {
        new JavaError(context, javaException);
      },
      kill(code) {
        if (context.killedWithCode !== null) {
          return;
        }
        context.killedWithCode = code;
        if (context.onExit !== null) {
          context.onExit(code);
        }
      }
    };
  }
  function asyncImports(imports, context) {
    imports.teavmAsync = {
      offer(instance, fn, time) {
        const dt = Math.max(0, time - Date.now());
        return setTimeout(() => {
          if (context.killedWithCode !== null) {
            return;
          }
          try {
            fn(instance);
          } catch (e) {
            if (context.killedWithCode === null) {
              throw e;
            }
          }
        }, dt);
      },
      kill(id) {
        clearTimeout(id);
      }
    };
  }
  function getMemoryDefaults(module) {
    const sections = WebAssembly.Module.customSections(module, "teavm.memoryRequirements");
    if (sections.length !== 1) {
      return {};
    }
    return JSON.parse(new TextDecoder().decode(sections[0]));
  }
  function jsoImports(imports, context, stringBuiltins) {
    const javaObjectSymbol = /* @__PURE__ */ Symbol("javaObject");
    const functionsSymbol = /* @__PURE__ */ Symbol("functions");
    const functionOriginSymbol = /* @__PURE__ */ Symbol("functionOrigin");
    const wrapperCallMarkerSymbol = /* @__PURE__ */ Symbol("wrapperCallMarker");
    const jsWrappers = /* @__PURE__ */ new WeakMap();
    const javaWrappers = /* @__PURE__ */ new WeakMap();
    const primitiveWrappers = /* @__PURE__ */ new Map();
    const primitiveFinalization = new FinalizationRegistry((token) => primitiveWrappers.delete(token));
    const hashCodes = /* @__PURE__ */ new WeakMap();
    let lastHashCode = 2463534242;
    const nextHashCode = () => {
      let x = lastHashCode;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      lastHashCode = x;
      return x;
    };
    function identity(value) {
      return value;
    }
    function sanitizeName(str) {
      let result = "";
      const firstChar = str.charAt(0);
      result += isIdentifierStart(firstChar) ? firstChar : "_";
      for (let i = 1; i < str.length; ++i) {
        const c = str.charAt(i);
        result += isIdentifierPart(c) ? c : "_";
      }
      return result;
    }
    function isIdentifierStart(s) {
      return s >= "A" && s <= "Z" || s >= "a" && s <= "z" || s === "_" || s === "$";
    }
    function isIdentifierPart(s) {
      return isIdentifierStart(s) || s >= "0" && s <= "9";
    }
    function setProperty(obj, prop, value) {
      if (obj === null) {
        setGlobalName(prop, value);
      } else {
        obj[prop] = value;
      }
    }
    function javaExceptionToJs(e) {
      if (e instanceof WebAssembly.Exception) {
        const tag = context.exports["teavm.javaException"];
        const getJsException = context.exports["teavm.getJsException"];
        if (e.is(tag)) {
          const javaException = e.getArg(tag, 0);
          const extracted = extractException(javaException);
          if (extracted !== null) {
            return extracted;
          }
          let wrapper = getJsException(javaException);
          if (typeof wrapper === "undefined") {
            wrapper = new JavaError(context, javaException);
          }
          return wrapper;
        }
      }
      return e;
    }
    function jsExceptionAsJava(e) {
      if (javaExceptionSymbol in e) {
        return e[javaExceptionSymbol];
      } else {
        return context.exports["teavm.js.wrapException"](e);
      }
    }
    function rethrowJsAsJava(e) {
      context.exports["teavm.js.throwException"](jsExceptionAsJava(e));
      throw e;
    }
    function extractException(e) {
      return context.exports["teavm.js.extractException"](e);
    }
    function rethrowJavaAsJs(e) {
      if (context.killedWithCode !== null) {
        throw terminatedError(context);
      }
      throw javaExceptionToJs(e);
    }
    const checkAliveFn = () => checkAlive(context);
    function getProperty(obj, prop) {
      try {
        return obj !== null ? obj[prop] : getGlobalName(prop);
      } catch (e) {
        rethrowJsAsJava(e);
      }
    }
    function defineFunction(fn, vararg) {
      const params = [];
      const paramsForString = [];
      for (let i = 0; i < fn.length; ++i) {
        const name = "p" + i;
        params.push(name);
        paramsForString.push(name);
      }
      if (vararg) {
        const last = paramsForString.length - 1;
        paramsForString[last] = "..." + paramsForString[last];
      }
      const paramsAsString = paramsForString.join(", ");
      return new Function(
        "rethrowJavaAsJs",
        "checkAlive",
        "fn",
        `return function(${paramsAsString}) {
    checkAlive();
    try {
        return fn(${params.join(", ")});
    } catch (e) {
        rethrowJavaAsJs(e);
    }
};`
      )(rethrowJavaAsJs, checkAliveFn, fn);
    }
    function renameConstructor(name, c) {
      return new Function(
        "constructor",
        `return function ${name}(marker, javaObject) {
    return constructor.call(this, marker, javaObject);
}
`
      )(c);
    }
    imports.teavmJso = {
      stringBuiltinsSupported: () => stringBuiltins,
      isUndefined: (o) => typeof o === "undefined",
      emptyArray: () => [],
      appendToArray: (array, e) => array.push(e),
      unwrapBoolean: (value) => value ? 1 : 0,
      wrapBoolean: (value) => !!value,
      getProperty,
      setProperty,
      setPropertyPure: setProperty,
      global(name) {
        try {
          return getGlobalName(name);
        } catch (e) {
          rethrowJsAsJava(e);
        }
      },
      createClass(name, parent, constructor) {
        name = sanitizeName(name ?? "JavaObject");
        let action;
        const fn = renameConstructor(name, function javajava(marker, javaObject) {
          if (marker === wrapperCallMarkerSymbol) {
            action.call(this, javaObject);
          } else if (constructor === null) {
            throw new Error("This class can't be instantiated directly");
          } else {
            checkAlive(context);
            try {
              return constructor.apply(null, arguments);
            } catch (e) {
              rethrowJavaAsJs(e);
            }
          }
        });
        if (parent === null) {
          action = function(javaObject) {
            this[javaObjectSymbol] = javaObject;
            this[functionsSymbol] = null;
          };
        } else {
          action = function(javaObject) {
            parent.call(this, javaObject);
          };
        }
        fn.prototype = Object.create(parent ? parent.prototype : Object.prototype);
        fn.prototype.constructor = fn;
        const boundFn = renameConstructor(name, function(javaObject) {
          return fn.call(this, wrapperCallMarkerSymbol, javaObject);
        });
        boundFn[wrapperCallMarkerSymbol] = fn;
        boundFn.prototype = fn.prototype;
        return boundFn;
      },
      exportClass(cls) {
        return cls[wrapperCallMarkerSymbol];
      },
      defineMethod(cls, name, fn, vararg) {
        const params = [];
        const paramsForString = [];
        for (let i = 1; i < fn.length; ++i) {
          const p = "p" + i;
          params.push(p);
          paramsForString.push(p);
        }
        if (vararg) {
          const last = paramsForString.length - 1;
          paramsForString[last] = "..." + paramsForString[last];
        }
        const paramsAsString = paramsForString.join(", ");
        cls.prototype[name] = new Function(
          "rethrowJavaAsJs",
          "checkAlive",
          "fn",
          `return function(${paramsAsString}) {
    checkAlive();
    try {
        return fn(${["this", ...params].join(", ")});
    } catch (e) {
        rethrowJavaAsJs(e);
    }
};`
        )(rethrowJavaAsJs, checkAliveFn, fn);
      },
      defineStaticMethod(cls, name, fn, vararg) {
        cls[name] = defineFunction(fn, vararg);
      },
      defineFunction,
      defineProperty(cls, name, getFn, setFn) {
        const descriptor = {
          get() {
            checkAlive(context);
            try {
              return getFn(this);
            } catch (e) {
              rethrowJavaAsJs(e);
            }
          }
        };
        if (setFn !== null) {
          descriptor.set = function(value) {
            checkAlive(context);
            try {
              setFn(this, value);
            } catch (e) {
              rethrowJavaAsJs(e);
            }
          };
        }
        Object.defineProperty(cls.prototype, name, descriptor);
      },
      defineStaticProperty(cls, name, getFn, setFn) {
        const descriptor = {
          get() {
            checkAlive(context);
            try {
              return getFn();
            } catch (e) {
              rethrowJavaAsJs(e);
            }
          }
        };
        if (setFn !== null) {
          descriptor.set = function(value) {
            checkAlive(context);
            try {
              setFn(value);
            } catch (e) {
              rethrowJavaAsJs(e);
            }
          };
        }
        Object.defineProperty(cls, name, descriptor);
      },
      javaObjectToJS(instance, cls) {
        if (instance === null) {
          return null;
        }
        const existing = jsWrappers.get(instance);
        if (typeof existing != "undefined") {
          const result = existing.deref();
          if (typeof result !== "undefined") {
            return result;
          }
        }
        const obj = new cls(instance);
        jsWrappers.set(instance, new WeakRef(obj));
        return obj;
      },
      unwrapJavaObject(instance) {
        return instance[javaObjectSymbol];
      },
      asFunction(instance, propertyName) {
        if (instance === null || instance === void 0) {
          return null;
        }
        let functions = instance[functionsSymbol];
        if (functions === null) {
          functions = /* @__PURE__ */ Object.create(null);
          instance[functionsSymbol] = functions;
        }
        let result = functions[propertyName];
        if (typeof result !== "function") {
          result = function() {
            return instance[propertyName].apply(instance, arguments);
          };
          result[functionOriginSymbol] = instance;
          functions[propertyName] = result;
        }
        return result;
      },
      functionAsObject(fn, property) {
        if (fn === null || fn === void 0) {
          return null;
        }
        const origin = fn[functionOriginSymbol];
        if (typeof origin !== "undefined") {
          const functions = origin[functionsSymbol];
          if (functions !== void 0 && functions[property] === fn) {
            return origin;
          }
        }
        return {
          [property]: function(...args) {
            try {
              return fn(...args);
            } catch (e) {
              rethrowJavaAsJs(e);
            }
          }
        };
      },
      wrapObject(obj) {
        if (obj === null) {
          return null;
        }
        if (typeof obj === "object" || typeof obj === "function" || typeof obj === "symbol") {
          const asRecord = obj;
          let result = asRecord[javaObjectSymbol];
          if (typeof result === "object") {
            return result;
          }
          result = javaWrappers.get(obj)?.deref();
          if (result !== void 0) {
            return result;
          }
          result = context.exports["teavm.jso.createWrapper"](obj);
          javaWrappers.set(obj, new WeakRef(result));
          return result;
        } else {
          let result = primitiveWrappers.get(obj)?.deref();
          if (result !== void 0) {
            return result;
          }
          result = context.exports["teavm.jso.createWrapper"](obj);
          primitiveWrappers.set(obj, new WeakRef(result));
          primitiveFinalization.register(result, obj);
          return result;
        }
      },
      isPrimitive: (value, type) => typeof value === type || value === null,
      instanceOf: (value, type) => value instanceof type,
      instanceOfOrNull: (value, type) => value === null || value instanceof type,
      sameRef: (a, b) => a === b,
      hashCode: (obj) => {
        if (typeof obj === "object" || typeof obj === "function" || typeof obj === "symbol") {
          let code = hashCodes.get(obj);
          if (typeof code === "number") {
            return code;
          }
          code = nextHashCode();
          hashCodes.set(obj, code);
          return code;
        } else if (typeof obj === "number") {
          return obj | 0;
        } else if (typeof obj === "bigint") {
          return Number(BigInt.asIntN(32, obj));
        } else if (typeof obj === "boolean") {
          return obj ? 1 : 0;
        } else {
          return 0;
        }
      },
      apply: (instance, method, args) => {
        try {
          if (instance === null) {
            const fn = getGlobalName(method);
            return fn(...args);
          } else {
            return instance[method](...args);
          }
        } catch (e) {
          rethrowJsAsJava(e);
        }
      },
      concatArray: (a, b) => [...a, ...b],
      getJavaException: (e) => e[javaExceptionSymbol],
      getJSException: (e) => {
        const getJsException = context.exports["teavm.getJsException"];
        return getJsException(e);
      },
      jsExports: () => context.userExports
    };
    for (const name of [
      "wrapByte",
      "wrapShort",
      "wrapChar",
      "wrapInt",
      "wrapLong",
      "wrapFloat",
      "wrapDouble",
      "unwrapByte",
      "unwrapShort",
      "unwrapChar",
      "unwrapInt",
      "unwrapLong",
      "unwrapFloat",
      "unwrapDouble"
    ]) {
      imports.teavmJso[name] = identity;
    }
    function wrapCallFromJavaToJs(call) {
      try {
        return call();
      } catch (e) {
        rethrowJsAsJava(e);
      }
    }
    const argumentList = [];
    for (let i = 0; i < 32; ++i) {
      const args = argumentList.length === 0 ? "" : argumentList.join(", ");
      const argsAndBody = [...argumentList, "body"].join(", ");
      imports.teavmJso["createFunction" + i] = new Function(
        "wrapCallFromJavaToJs",
        ...argumentList,
        "body",
        `return new Function('wrapCallFromJavaToJs', ${argsAndBody}).bind(this, wrapCallFromJavaToJs);`
      ).bind(null, wrapCallFromJavaToJs);
      imports.teavmJso["bindFunction" + i] = (f, ...bindArgs) => f.bind(null, ...bindArgs);
      imports.teavmJso["callFunction" + i] = new Function(
        "rethrowJsAsJava",
        "fn",
        ...argumentList,
        `try {
    return fn(${args});
} catch (e) {
    rethrowJsAsJava(e);
}`
      ).bind(null, rethrowJsAsJava);
      imports.teavmJso["callMethod" + i] = new Function(
        "rethrowJsAsJava",
        "getGlobalName",
        "instance",
        "method",
        ...argumentList,
        `try {
    return instance !== null
        ? instance[method](${args})
        : getGlobalName(method)(${args});
} catch (e) {
    rethrowJsAsJava(e);
}`
      ).bind(null, rethrowJsAsJava, getGlobalName);
      imports.teavmJso["construct" + i] = new Function(
        "rethrowJsAsJava",
        "constructor",
        ...argumentList,
        `try {
    return new constructor(${args});
} catch (e) {
    rethrowJsAsJava(e);
}`
      ).bind(null, rethrowJsAsJava);
      imports.teavmJso["arrayOf" + i] = new Function(
        ...argumentList,
        "return [" + args + "]"
      );
      argumentList.push("p" + (i + 1));
    }
  }
  function wrapImport(importObj) {
    return new Proxy(importObj, {
      get(target, prop) {
        const result = target[prop];
        return new WebAssembly.Global({ value: "externref", mutable: false }, result);
      }
    });
  }
  async function wrapImports(wasmModule, imports) {
    const promises = [];
    const propertiesToAdd = {};
    for (const { module, name } of extractImports(wasmModule)) {
      if (module in imports) {
        continue;
      }
      let names = propertiesToAdd[module];
      if (names === void 0) {
        const namesByModule = [];
        names = namesByModule;
        propertiesToAdd[module] = names;
        promises.push((async () => {
          const moduleInstance = await import(module);
          const importsByModule = {};
          for (const n of namesByModule) {
            const importedName = n === "__self__" ? moduleInstance : moduleInstance[n];
            importsByModule[n] = new WebAssembly.Global(
              { value: "externref", mutable: false },
              importedName
            );
          }
          imports[module] = importsByModule;
        })());
      }
      names.push(name);
    }
    if (promises.length === 0) {
      return;
    }
    await Promise.all(promises);
  }
  function extractImports(module) {
    const sections = WebAssembly.Module.customSections(module, "teavm.imports");
    if (sections.length !== 1) {
      return WebAssembly.Module.imports(module).filter((importDecl) => importDecl.kind === "global");
    }
    return JSON.parse(new TextDecoder().decode(sections[0]));
  }
  async function load(src, options) {
    if (!options) {
      options = {};
    }
    const isNodeJs = options.nodejs || typeof process !== "undefined";
    const emscriptenModulePaths = options.emscriptenModules ?? {};
    const deobfuscatorOptions = options.stackDeobfuscator ?? {};
    const debugInfoLocation = deobfuscatorOptions.infoLocation ?? "auto";
    const compilationPromise = compileModule(src, isNodeJs);
    const [deobfuscatorFactory, module, debugInfo, emscriptenModules] = await Promise.all([
      deobfuscatorOptions.enabled ? getDeobfuscator(src, deobfuscatorOptions, isNodeJs) : Promise.resolve(null),
      compilationPromise,
      fetchExternalDebugInfo(src, debugInfoLocation, deobfuscatorOptions, isNodeJs),
      loadEmscriptenModules(emscriptenModulePaths, isNodeJs)
    ]);
    const importObj = {};
    const userExports = {};
    const onExit = isNodeJs ? (code) => process.exit(code) : options.onExit;
    const defaultsResult = defaults(importObj, userExports, await hasStringBuiltins(), onExit);
    const allocator = await linkImports(importObj, options, module, emscriptenModules);
    if (typeof options.installImports !== "undefined") {
      options.installImports(importObj);
    }
    if (!options.noAutoImports) {
      await wrapImports(module, importObj);
    }
    const instance = await WebAssembly.instantiate(module, importObj);
    allocator.malloc = instance.exports["teavm.malloc"];
    allocator.free = instance.exports["teavm.free"];
    allocator.realloc = instance.exports["teavm.realloc"];
    defaultsResult.supplyExports(instance.exports);
    if (deobfuscatorFactory) {
      const moduleToPass = debugInfoLocation === "auto" || debugInfoLocation === "embedded" ? module : null;
      const deobfuscator = createDeobfuscator(moduleToPass, debugInfo, deobfuscatorFactory);
      if (deobfuscator !== null) {
        defaultsResult.supplyStackDeobfuscator(deobfuscator);
      }
    }
    const teavm = {
      exports: userExports,
      instance,
      module,
      get killedWithCode() {
        return defaultsResult.killedWithCode;
      }
    };
    for (const key in instance.exports) {
      const exportObj = instance.exports[key];
      if (exportObj instanceof WebAssembly.Global) {
        Object.defineProperty(userExports, key, {
          get: () => exportObj.value
        });
      }
    }
    return teavm;
  }
  async function compileModule(src, isNodeJs) {
    if (typeof src !== "string") {
      return await WebAssembly.compile(src, { builtins: ["js-string"] });
    }
    const [response, close] = await openPath(src, isNodeJs);
    const result = await WebAssembly.compileStreaming(response, { builtins: ["js-string"] });
    close();
    return result;
  }
  var hasStringBuiltinsPromise = null;
  function hasStringBuiltins() {
    if (hasStringBuiltinsPromise === null) {
      hasStringBuiltinsPromise = (async () => {
        const bytes = new Int8Array([
          0,
          97,
          115,
          109,
          1,
          0,
          0,
          0,
          1,
          7,
          1,
          96,
          1,
          127,
          1,
          100,
          111,
          2,
          31,
          1,
          14,
          119,
          97,
          115,
          109,
          58,
          106,
          115,
          45,
          115,
          116,
          114,
          105,
          110,
          103,
          12,
          102,
          114,
          111,
          109,
          67,
          104,
          97,
          114,
          67,
          111,
          100,
          101,
          0,
          0,
          3,
          1,
          0,
          5,
          4,
          1,
          1,
          0,
          0,
          7,
          10,
          1,
          6,
          109,
          101,
          109,
          111,
          114,
          121,
          2,
          0,
          10,
          -127,
          -128,
          -128,
          0,
          0
        ]);
        try {
          const response = new Response(bytes, {
            headers: { "Content-Type": "application/wasm" }
          });
          const module = await WebAssembly.compileStreaming(response, { builtins: ["js-string"] });
          await WebAssembly.instantiate(module, {});
          return true;
        } catch (e) {
          return false;
        }
      })();
    }
    return hasStringBuiltinsPromise;
  }
  async function getDeobfuscator(path, options, isNodeJs) {
    if (typeof path !== "string" && !options.path) {
      return null;
    }
    try {
      const importObj = {};
      const module = await compileModule(options.path ?? `${path}-deobfuscator.wasm`, isNodeJs);
      const defaultsResult = defaults(importObj, {}, await hasStringBuiltins());
      await linkImports(importObj, {}, module, []);
      const instance = await WebAssembly.instantiate(module, importObj);
      defaultsResult.supplyExports(instance.exports);
      return instance;
    } catch (e) {
      console.warn("Could not load deobfuscator", e);
      return null;
    }
  }
  async function openPath(src, isNodeJs) {
    if (!isNodeJs) {
      const response = await fetch(src);
      return [response, () => {
      }];
    } else {
      const fs = await importNodeFs();
      const fileHandle = await fs.open(src, "r");
      const stream = await fileHandle.readableWebStream();
      const response = new Response(stream, {
        headers: { "Content-Type": "application/wasm" }
      });
      return [response, () => fileHandle.close()];
    }
  }
  var nodeFsImportObject;
  async function importNodeFs() {
    if (!nodeFsImportObject) {
      nodeFsImportObject = import("node:fs/promises");
    }
    return await nodeFsImportObject;
  }
  function createDeobfuscator(module, externalData, deobfuscatorFactory) {
    let deobfuscator = null;
    let deobfuscatorInitialized = false;
    function ensureDeobfuscator() {
      if (!deobfuscatorInitialized) {
        deobfuscatorInitialized = true;
        if (externalData !== null) {
          try {
            deobfuscator = deobfuscatorFactory.exports["createFromExternalFile"].value(externalData);
          } catch (e) {
            console.warn("Could not load create deobfuscator", e);
          }
        }
        if (deobfuscator == null && module !== null) {
          try {
            deobfuscator = deobfuscatorFactory.exports["createForModule"].value(module);
          } catch (e) {
            console.warn("Could not create deobfuscator from module data", e);
          }
        }
      }
    }
    return (addresses) => {
      ensureDeobfuscator();
      return deobfuscator !== null ? deobfuscator.deobfuscate(addresses) : [];
    };
  }
  async function fetchExternalDebugInfo(path, debugInfoLocation, options, isNodeJs) {
    if (!options.enabled) {
      return null;
    }
    if (typeof path !== "string" && !options.externalInfoPath) {
      return null;
    }
    if (debugInfoLocation !== "auto" && debugInfoLocation !== "external") {
      return null;
    }
    if (typeof options.externalInfoPath === "object" && options.externalInfoPath instanceof Int8Array) {
      return options.externalInfoPath;
    }
    const location = options.externalInfoPath ?? path + ".teadbg";
    let buffer;
    if (!isNodeJs) {
      const response = await fetch(location);
      if (!response.ok) {
        return null;
      }
      buffer = await response.arrayBuffer();
    } else {
      const fs = await importNodeFs();
      buffer = (await fs.readFile(location)).buffer;
    }
    return new Int8Array(buffer);
  }
  async function loadEmscriptenModules(emscriptenModulePaths, isNodeJs) {
    const keysValues = Object.entries(emscriptenModulePaths);
    return Promise.all(keysValues.map(async ([key, { pathToJs, pathToWasm }]) => {
      const [response, close] = await openPath(pathToWasm, isNodeJs);
      const [jsLoader, wasmModule] = await Promise.all([
        import(pathToJs),
        WebAssembly.compileStreaming(response)
      ]);
      const result = {
        name: key,
        jsLoader: jsLoader.default,
        wasmModule
      };
      close();
      return result;
    }));
  }

  // src/main/js/wasm-gc-runtime/simple-wrapper.ts
  var teavmGlobal = globalThis;
  var ns = teavmGlobal["TeaVM"] || {};
  teavmGlobal["TeaVM"] = ns;
  ns["wasmGC"] = ns["wasmGC"] || { load, defaults, wrapImport, ExitError };
})();

if (typeof document !== "undefined") {
window.__eaglerEpkIndex={"version":1,"originalBytes":0,"packs":{"sounds.epk":{"size":35413476,"entries":[["assets/minecraft/sounds/ambient/cave/cave1.ogg",132,33948],["assets/minecraft/sounds/ambient/cave/cave10.ogg",34142,22725],["assets/minecraft/sounds/ambient/cave/cave11.ogg",56929,36963],["assets/minecraft/sounds/ambient/cave/cave12.ogg",93954,21193],["assets/minecraft/sounds/ambient/cave/cave13.ogg",115209,29512],["assets/minecraft/sounds/ambient/cave/cave14.ogg",144783,88989],["assets/minecraft/sounds/ambient/cave/cave15.ogg",233834,58609],["assets/minecraft/sounds/ambient/cave/cave16.ogg",292505,46306],["assets/minecraft/sounds/ambient/cave/cave17.ogg",338873,97499],["assets/minecraft/sounds/ambient/cave/cave18.ogg",436434,60882],["assets/minecraft/sounds/ambient/cave/cave19.ogg",497378,98151],["assets/minecraft/sounds/ambient/cave/cave2.ogg",595590,48741],["assets/minecraft/sounds/ambient/cave/cave3.ogg",644392,50958],["assets/minecraft/sounds/ambient/cave/cave4.ogg",695411,49499],["assets/minecraft/sounds/ambient/cave/cave5.ogg",744971,67196],["assets/minecraft/sounds/ambient/cave/cave6.ogg",812228,42176],["assets/minecraft/sounds/ambient/cave/cave7.ogg",854465,45278],["assets/minecraft/sounds/ambient/cave/cave8.ogg",899804,49295],["assets/minecraft/sounds/ambient/cave/cave9.ogg",949160,27096],["assets/minecraft/sounds/ambient/underwater/additions/animal1.ogg",976335,251909],["assets/minecraft/sounds/ambient/underwater/additions/animal2.ogg",1228323,38811],["assets/minecraft/sounds/ambient/underwater/additions/bass_whale1.ogg",1267217,69205],["assets/minecraft/sounds/ambient/underwater/additions/bass_whale2.ogg",1336505,77125],["assets/minecraft/sounds/ambient/underwater/additions/bubbles1.ogg",1413710,39554],["assets/minecraft/sounds/ambient/underwater/additions/bubbles2.ogg",1453344,20234],["assets/minecraft/sounds/ambient/underwater/additions/bubbles3.ogg",1473658,28101],["assets/minecraft/sounds/ambient/underwater/additions/bubbles4.ogg",1501839,52699],["assets/minecraft/sounds/ambient/underwater/additions/bubbles5.ogg",1554618,54404],["assets/minecraft/sounds/ambient/underwater/additions/bubbles6.ogg",1609102,62362],["assets/minecraft/sounds/ambient/underwater/additions/crackles1.ogg",1671545,43749],["assets/minecraft/sounds/ambient/underwater/additions/crackles2.ogg",1715375,38562],["assets/minecraft/sounds/ambient/underwater/additions/dark1.ogg",1754014,174643],["assets/minecraft/sounds/ambient/underwater/additions/dark2.ogg",1928734,139004],["assets/minecraft/sounds/ambient/underwater/additions/dark3.ogg",2067815,103982],["assets/minecraft/sounds/ambient/underwater/additions/dark4.ogg",2171874,75239],["assets/minecraft/sounds/ambient/underwater/additions/driplets1.ogg",2247194,41760],["assets/minecraft/sounds/ambient/underwater/additions/driplets2.ogg",2289035,60076],["assets/minecraft/sounds/ambient/underwater/additions/earth_crack.ogg",2349194,55552],["assets/minecraft/sounds/ambient/underwater/additions/water1.ogg",2404824,126423],["assets/minecraft/sounds/ambient/underwater/additions/water2.ogg",2531325,89094],["assets/minecraft/sounds/ambient/underwater/enter1.ogg",2620487,83001],["assets/minecraft/sounds/ambient/underwater/enter2.ogg",2703556,58834],["assets/minecraft/sounds/ambient/underwater/enter3.ogg",2762458,60138],["assets/minecraft/sounds/ambient/underwater/exit1.ogg",2822663,94195],["assets/minecraft/sounds/ambient/underwater/exit2.ogg",2916925,72994],["assets/minecraft/sounds/ambient/underwater/exit3.ogg",2989986,65214],["assets/minecraft/sounds/ambient/underwater/underwater_ambience.ogg",3055281,650488],["assets/minecraft/sounds/ambient/weather/rain1.ogg",3705833,22230],["assets/minecraft/sounds/ambient/weather/rain2.ogg",3728127,23292],["assets/minecraft/sounds/ambient/weather/rain3.ogg",3751483,23967],["assets/minecraft/sounds/ambient/weather/rain4.ogg",3775514,23963],["assets/minecraft/sounds/ambient/weather/rain5.ogg",3799541,22157],["assets/minecraft/sounds/ambient/weather/rain6.ogg",3821762,23159],["assets/minecraft/sounds/ambient/weather/rain7.ogg",3844985,23713],["assets/minecraft/sounds/ambient/weather/rain8.ogg",3868762,24855],["assets/minecraft/sounds/ambient/weather/thunder1.ogg",3893684,24468],["assets/minecraft/sounds/ambient/weather/thunder2.ogg",3918219,25571],["assets/minecraft/sounds/ambient/weather/thunder3.ogg",3943857,27653],["assets/minecraft/sounds/block/bamboo/place1.ogg",3971572,11581],["assets/minecraft/sounds/block/bamboo/place2.ogg",3983215,12576],["assets/minecraft/sounds/block/bamboo/place3.ogg",3995853,11598],["assets/minecraft/sounds/block/bamboo/place4.ogg",4007513,11527],["assets/minecraft/sounds/block/bamboo/place5.ogg",4019102,12313],["assets/minecraft/sounds/block/bamboo/place6.ogg",4031477,11838],["assets/minecraft/sounds/block/bamboo/sapling_hit1.ogg",4043383,9815],["assets/minecraft/sounds/block/bamboo/sapling_hit2.ogg",4053266,12582],["assets/minecraft/sounds/block/bamboo/sapling_hit3.ogg",4065916,9681],["assets/minecraft/sounds/block/bamboo/sapling_hit4.ogg",4075665,10833],["assets/minecraft/sounds/block/bamboo/sapling_hit5.ogg",4086566,12646],["assets/minecraft/sounds/block/bamboo/sapling_place1.ogg",4099282,13570],["assets/minecraft/sounds/block/bamboo/sapling_place2.ogg",4112922,13978],["assets/minecraft/sounds/block/bamboo/sapling_place3.ogg",4126970,13630],["assets/minecraft/sounds/block/bamboo/sapling_place4.ogg",4140670,13307],["assets/minecraft/sounds/block/bamboo/sapling_place5.ogg",4154047,14242],["assets/minecraft/sounds/block/bamboo/sapling_place6.ogg",4168359,13918],["assets/minecraft/sounds/block/bamboo/step1.ogg",4182338,11181],["assets/minecraft/sounds/block/bamboo/step2.ogg",4193580,10858],["assets/minecraft/sounds/block/bamboo/step3.ogg",4204499,10569],["assets/minecraft/sounds/block/bamboo/step4.ogg",4215129,10648],["assets/minecraft/sounds/block/bamboo/step5.ogg",4225838,10495],["assets/minecraft/sounds/block/bamboo/step6.ogg",4236394,9941],["assets/minecraft/sounds/block/barrel/close.ogg",4246396,16195],["assets/minecraft/sounds/block/barrel/open1.ogg",4262652,16567],["assets/minecraft/sounds/block/barrel/open2.ogg",4279280,18841],["assets/minecraft/sounds/block/beacon/activate.ogg",4298185,39927],["assets/minecraft/sounds/block/beacon/ambient.ogg",4338175,132987],["assets/minecraft/sounds/block/beacon/deactivate.ogg",4471228,38333],["assets/minecraft/sounds/block/beacon/power1.ogg",4509623,58640],["assets/minecraft/sounds/block/beacon/power2.ogg",4568325,54437],["assets/minecraft/sounds/block/beacon/power3.ogg",4622824,52954],["assets/minecraft/sounds/block/beehive/drip1.ogg",4675840,11443],["assets/minecraft/sounds/block/beehive/drip2.ogg",4687345,9032],["assets/minecraft/sounds/block/beehive/drip3.ogg",4696439,9054],["assets/minecraft/sounds/block/beehive/drip4.ogg",4705555,17621],["assets/minecraft/sounds/block/beehive/drip5.ogg",4723238,23407],["assets/minecraft/sounds/block/beehive/drip6.ogg",4746707,20892],["assets/minecraft/sounds/block/beehive/enter.ogg",4767661,36678],["assets/minecraft/sounds/block/beehive/exit.ogg",4804400,15819],["assets/minecraft/sounds/block/beehive/shear.ogg",4820281,16396],["assets/minecraft/sounds/block/beehive/work1.ogg",4836739,31142],["assets/minecraft/sounds/block/beehive/work2.ogg",4867943,43644],["assets/minecraft/sounds/block/beehive/work3.ogg",4911649,38436],["assets/minecraft/sounds/block/beehive/work4.ogg",4950147,46364],["assets/minecraft/sounds/block/bell/bell_use01.ogg",4996575,10846],["assets/minecraft/sounds/block/bell/bell_use02.ogg",5007485,10714],["assets/minecraft/sounds/block/bell/resonate.ogg",5018261,25307],["assets/minecraft/sounds/block/blastfurnace/blastfurnace1.ogg",5043643,95345],["assets/minecraft/sounds/block/blastfurnace/blastfurnace2.ogg",5139063,97682],["assets/minecraft/sounds/block/blastfurnace/blastfurnace3.ogg",5236820,106757],["assets/minecraft/sounds/block/blastfurnace/blastfurnace4.ogg",5343652,100787],["assets/minecraft/sounds/block/blastfurnace/blastfurnace5.ogg",5444514,110028],["assets/minecraft/sounds/block/brewing_stand/brew1.ogg",5554610,11092],["assets/minecraft/sounds/block/brewing_stand/brew2.ogg",5565770,12877],["assets/minecraft/sounds/block/bubble_column/bubble1.ogg",5578717,14211],["assets/minecraft/sounds/block/bubble_column/bubble2.ogg",5592998,10322],["assets/minecraft/sounds/block/bubble_column/bubble3.ogg",5603390,12425],["assets/minecraft/sounds/block/bubble_column/upwards_ambient1.ogg",5615894,29145],["assets/minecraft/sounds/block/bubble_column/upwards_ambient2.ogg",5645118,56352],["assets/minecraft/sounds/block/bubble_column/upwards_ambient3.ogg",5701549,44722],["assets/minecraft/sounds/block/bubble_column/upwards_ambient4.ogg",5746350,39360],["assets/minecraft/sounds/block/bubble_column/upwards_ambient5.ogg",5785789,83114],["assets/minecraft/sounds/block/bubble_column/upwards_inside.ogg",5868980,98104],["assets/minecraft/sounds/block/bubble_column/whirlpool_ambient1.ogg",5967165,83869],["assets/minecraft/sounds/block/bubble_column/whirlpool_ambient2.ogg",6051115,70276],["assets/minecraft/sounds/block/bubble_column/whirlpool_ambient3.ogg",6121472,63797],["assets/minecraft/sounds/block/bubble_column/whirlpool_ambient4.ogg",6185350,59997],["assets/minecraft/sounds/block/bubble_column/whirlpool_ambient5.ogg",6245428,45366],["assets/minecraft/sounds/block/bubble_column/whirlpool_inside.ogg",6290873,54261],["assets/minecraft/sounds/block/campfire/crackle1.ogg",6345200,19377],["assets/minecraft/sounds/block/campfire/crackle2.ogg",6364643,17334],["assets/minecraft/sounds/block/campfire/crackle3.ogg",6382043,19745],["assets/minecraft/sounds/block/campfire/crackle4.ogg",6401854,12572],["assets/minecraft/sounds/block/campfire/crackle5.ogg",6414492,14104],["assets/minecraft/sounds/block/campfire/crackle6.ogg",6428662,13172],["assets/minecraft/sounds/block/cauldron/dye1.ogg",6441896,39603],["assets/minecraft/sounds/block/cauldron/dye2.ogg",6481561,38651],["assets/minecraft/sounds/block/cauldron/dye3.ogg",6520274,36693],["assets/minecraft/sounds/block/chest/close.ogg",6557027,7590],["assets/minecraft/sounds/block/chest/close2.ogg",6564678,7896],["assets/minecraft/sounds/block/chest/close3.ogg",6572635,7116],["assets/minecraft/sounds/block/chest/open.ogg",6579810,8916],["assets/minecraft/sounds/block/chorus_flower/death1.ogg",6588795,16467],["assets/minecraft/sounds/block/chorus_flower/death2.ogg",6605331,16267],["assets/minecraft/sounds/block/chorus_flower/death3.ogg",6621667,10243],["assets/minecraft/sounds/block/chorus_flower/grow1.ogg",6631978,13938],["assets/minecraft/sounds/block/chorus_flower/grow2.ogg",6645984,15249],["assets/minecraft/sounds/block/chorus_flower/grow3.ogg",6661301,17264],["assets/minecraft/sounds/block/chorus_flower/grow4.ogg",6678633,14078],["assets/minecraft/sounds/block/composter/empty1.ogg",6692776,10769],["assets/minecraft/sounds/block/composter/empty2.ogg",6703610,11363],["assets/minecraft/sounds/block/composter/empty3.ogg",6715038,12765],["assets/minecraft/sounds/block/composter/fill1.ogg",6727867,13273],["assets/minecraft/sounds/block/composter/fill2.ogg",6741204,12183],["assets/minecraft/sounds/block/composter/fill3.ogg",6753451,13309],["assets/minecraft/sounds/block/composter/fill4.ogg",6766824,13048],["assets/minecraft/sounds/block/composter/fill_success1.ogg",6779944,15565],["assets/minecraft/sounds/block/composter/fill_success2.ogg",6795581,15926],["assets/minecraft/sounds/block/composter/fill_success3.ogg",6811579,15575],["assets/minecraft/sounds/block/composter/fill_success4.ogg",6827226,16567],["assets/minecraft/sounds/block/composter/ready1.ogg",6843858,30746],["assets/minecraft/sounds/block/composter/ready2.ogg",6874669,23758],["assets/minecraft/sounds/block/composter/ready3.ogg",6898492,24490],["assets/minecraft/sounds/block/composter/ready4.ogg",6923047,28959],["assets/minecraft/sounds/block/conduit/activate.ogg",6952071,46044],["assets/minecraft/sounds/block/conduit/ambient.ogg",6998179,69364],["assets/minecraft/sounds/block/conduit/attack1.ogg",7067607,67064],["assets/minecraft/sounds/block/conduit/attack2.ogg",7134735,57087],["assets/minecraft/sounds/block/conduit/attack3.ogg",7191886,66937],["assets/minecraft/sounds/block/conduit/deactivate.ogg",7258890,64125],["assets/minecraft/sounds/block/conduit/short1.ogg",7323078,46578],["assets/minecraft/sounds/block/conduit/short2.ogg",7369719,28256],["assets/minecraft/sounds/block/conduit/short3.ogg",7398038,43557],["assets/minecraft/sounds/block/conduit/short4.ogg",7441658,46003],["assets/minecraft/sounds/block/conduit/short5.ogg",7487724,36036],["assets/minecraft/sounds/block/conduit/short6.ogg",7523823,45372],["assets/minecraft/sounds/block/conduit/short7.ogg",7569258,43555],["assets/minecraft/sounds/block/conduit/short8.ogg",7612876,47892],["assets/minecraft/sounds/block/conduit/short9.ogg",7660831,43928],["assets/minecraft/sounds/block/enchantment_table/enchant1.ogg",7704834,14984],["assets/minecraft/sounds/block/enchantment_table/enchant2.ogg",7719893,14972],["assets/minecraft/sounds/block/enchantment_table/enchant3.ogg",7734940,16575],["assets/minecraft/sounds/block/end_portal/endportal.ogg",7751584,69852],["assets/minecraft/sounds/block/end_portal/eyeplace1.ogg",7821505,12211],["assets/minecraft/sounds/block/end_portal/eyeplace2.ogg",7833785,13533],["assets/minecraft/sounds/block/end_portal/eyeplace3.ogg",7847387,14092],["assets/minecraft/sounds/block/enderchest/close.ogg",7861544,7840],["assets/minecraft/sounds/block/enderchest/open.ogg",7869448,14277],["assets/minecraft/sounds/block/fence_gate/close1.ogg",7883791,6492],["assets/minecraft/sounds/block/fence_gate/close2.ogg",7890349,6649],["assets/minecraft/sounds/block/fence_gate/open1.ogg",7897063,6676],["assets/minecraft/sounds/block/fence_gate/open2.ogg",7903804,7018],["assets/minecraft/sounds/block/fletching_table/fletching_table1.ogg",7910903,31344],["assets/minecraft/sounds/block/fletching_table/fletching_table2.ogg",7942328,25627],["assets/minecraft/sounds/block/furnace/fire_crackle1.ogg",7968025,24373],["assets/minecraft/sounds/block/furnace/fire_crackle2.ogg",7992468,22697],["assets/minecraft/sounds/block/furnace/fire_crackle3.ogg",8015235,20394],["assets/minecraft/sounds/block/furnace/fire_crackle4.ogg",8035699,20583],["assets/minecraft/sounds/block/furnace/fire_crackle5.ogg",8056352,23872],["assets/minecraft/sounds/block/grindstone/grindstone1.ogg",8080295,19389],["assets/minecraft/sounds/block/grindstone/grindstone2.ogg",8099755,26991],["assets/minecraft/sounds/block/grindstone/grindstone3.ogg",8126817,29584],["assets/minecraft/sounds/block/honeyblock/break1.ogg",8156467,21143],["assets/minecraft/sounds/block/honeyblock/break2.ogg",8177676,21949],["assets/minecraft/sounds/block/honeyblock/break3.ogg",8199691,16606],["assets/minecraft/sounds/block/honeyblock/break4.ogg",8216363,21495],["assets/minecraft/sounds/block/honeyblock/break5.ogg",8237924,18584],["assets/minecraft/sounds/block/honeyblock/slide1.ogg",8256574,27182],["assets/minecraft/sounds/block/honeyblock/slide2.ogg",8283822,28425],["assets/minecraft/sounds/block/honeyblock/slide3.ogg",8312313,29290],["assets/minecraft/sounds/block/honeyblock/slide4.ogg",8341669,23133],["assets/minecraft/sounds/block/honeyblock/step1.ogg",8364867,35807],["assets/minecraft/sounds/block/honeyblock/step2.ogg",8400739,36764],["assets/minecraft/sounds/block/honeyblock/step3.ogg",8437568,20095],["assets/minecraft/sounds/block/honeyblock/step4.ogg",8457728,34372],["assets/minecraft/sounds/block/honeyblock/step5.ogg",8492165,23683],["assets/minecraft/sounds/block/iron_door/close1.ogg",8515913,6550],["assets/minecraft/sounds/block/iron_door/close2.ogg",8522528,6590],["assets/minecraft/sounds/block/iron_door/close3.ogg",8529183,6465],["assets/minecraft/sounds/block/iron_door/close4.ogg",8535713,6579],["assets/minecraft/sounds/block/iron_door/open1.ogg",8542356,7486],["assets/minecraft/sounds/block/iron_door/open2.ogg",8549906,7612],["assets/minecraft/sounds/block/iron_door/open3.ogg",8557582,6812],["assets/minecraft/sounds/block/iron_door/open4.ogg",8564458,7306],["assets/minecraft/sounds/block/iron_trapdoor/close1.ogg",8571833,5520],["assets/minecraft/sounds/block/iron_trapdoor/close2.ogg",8577422,5278],["assets/minecraft/sounds/block/iron_trapdoor/close3.ogg",8582769,5220],["assets/minecraft/sounds/block/iron_trapdoor/close4.ogg",8588058,5580],["assets/minecraft/sounds/block/iron_trapdoor/open1.ogg",8593706,5256],["assets/minecraft/sounds/block/iron_trapdoor/open2.ogg",8599030,5566],["assets/minecraft/sounds/block/iron_trapdoor/open3.ogg",8604664,4991],["assets/minecraft/sounds/block/iron_trapdoor/open4.ogg",8609723,5516],["assets/minecraft/sounds/block/lantern/break1.ogg",8615302,10597],["assets/minecraft/sounds/block/lantern/break2.ogg",8625962,11446],["assets/minecraft/sounds/block/lantern/break3.ogg",8637471,10693],["assets/minecraft/sounds/block/lantern/break4.ogg",8648227,11154],["assets/minecraft/sounds/block/lantern/break5.ogg",8659444,10804],["assets/minecraft/sounds/block/lantern/break6.ogg",8670311,11133],["assets/minecraft/sounds/block/lantern/place1.ogg",8681507,12708],["assets/minecraft/sounds/block/lantern/place2.ogg",8694278,12087],["assets/minecraft/sounds/block/lantern/place3.ogg",8706428,12346],["assets/minecraft/sounds/block/lantern/place4.ogg",8718837,11518],["assets/minecraft/sounds/block/lantern/place5.ogg",8730418,14939],["assets/minecraft/sounds/block/lantern/place6.ogg",8745420,11752],["assets/minecraft/sounds/block/pumpkin/carve1.ogg",8757235,18080],["assets/minecraft/sounds/block/pumpkin/carve2.ogg",8775378,17040],["assets/minecraft/sounds/block/scaffold/place1.ogg",8792482,12166],["assets/minecraft/sounds/block/scaffold/place2.ogg",8804712,10491],["assets/minecraft/sounds/block/scaffold/place3.ogg",8815267,11794],["assets/minecraft/sounds/block/scaffold/place4.ogg",8827125,10857],["assets/minecraft/sounds/block/shulker_box/close.ogg",8838048,8936],["assets/minecraft/sounds/block/shulker_box/open.ogg",8847049,9352],["assets/minecraft/sounds/block/smithing_table/smithing_table1.ogg",8856480,17017],["assets/minecraft/sounds/block/smithing_table/smithing_table2.ogg",8873576,15567],["assets/minecraft/sounds/block/smithing_table/smithing_table3.ogg",8889222,19309],["assets/minecraft/sounds/block/smoker/smoker1.ogg",8908594,90457],["assets/minecraft/sounds/block/smoker/smoker2.ogg",8999114,97645],["assets/minecraft/sounds/block/smoker/smoker3.ogg",9096822,100382],["assets/minecraft/sounds/block/smoker/smoker4.ogg",9197267,97324],["assets/minecraft/sounds/block/smoker/smoker5.ogg",9294654,110230],["assets/minecraft/sounds/block/sweet_berry_bush/break1.ogg",9404956,15581],["assets/minecraft/sounds/block/sweet_berry_bush/break2.ogg",9420609,16637],["assets/minecraft/sounds/block/sweet_berry_bush/break3.ogg",9437318,14841],["assets/minecraft/sounds/block/sweet_berry_bush/break4.ogg",9452231,15807],["assets/minecraft/sounds/block/sweet_berry_bush/place1.ogg",9468110,12199],["assets/minecraft/sounds/block/sweet_berry_bush/place2.ogg",9480381,13278],["assets/minecraft/sounds/block/sweet_berry_bush/place3.ogg",9493731,12993],["assets/minecraft/sounds/block/sweet_berry_bush/place4.ogg",9506796,13031],["assets/minecraft/sounds/block/sweet_berry_bush/place5.ogg",9519899,13401],["assets/minecraft/sounds/block/sweet_berry_bush/place6.ogg",9533372,13001],["assets/minecraft/sounds/block/waterlily/place1.ogg",9546438,5165],["assets/minecraft/sounds/block/waterlily/place2.ogg",9551668,5034],["assets/minecraft/sounds/block/waterlily/place3.ogg",9556767,5292],["assets/minecraft/sounds/block/waterlily/place4.ogg",9562124,5114],["assets/minecraft/sounds/block/wooden_door/close.ogg",9567304,6789],["assets/minecraft/sounds/block/wooden_door/close2.ogg",9574160,6504],["assets/minecraft/sounds/block/wooden_door/close3.ogg",9580731,6427],["assets/minecraft/sounds/block/wooden_door/close4.ogg",9587225,6363],["assets/minecraft/sounds/block/wooden_door/close5.ogg",9593655,11754],["assets/minecraft/sounds/block/wooden_door/close6.ogg",9605476,12570],["assets/minecraft/sounds/block/wooden_door/open.ogg",9618111,8011],["assets/minecraft/sounds/block/wooden_door/open2.ogg",9626188,7320],["assets/minecraft/sounds/block/wooden_door/open3.ogg",9633574,6820],["assets/minecraft/sounds/block/wooden_door/open4.ogg",9640460,7472],["assets/minecraft/sounds/block/wooden_trapdoor/close1.ogg",9648003,5519],["assets/minecraft/sounds/block/wooden_trapdoor/close2.ogg",9653593,5280],["assets/minecraft/sounds/block/wooden_trapdoor/close3.ogg",9658944,4887],["assets/minecraft/sounds/block/wooden_trapdoor/open1.ogg",9663901,5295],["assets/minecraft/sounds/block/wooden_trapdoor/open2.ogg",9669266,5389],["assets/minecraft/sounds/block/wooden_trapdoor/open3.ogg",9674725,5907],["assets/minecraft/sounds/block/wooden_trapdoor/open4.ogg",9680702,5788],["assets/minecraft/sounds/block/wooden_trapdoor/open5.ogg",9686560,5760],["assets/minecraft/sounds/damage/fallbig.ogg",9692377,6079],["assets/minecraft/sounds/damage/fallsmall.ogg",9698515,5232],["assets/minecraft/sounds/damage/hit1.ogg",9703801,6539],["assets/minecraft/sounds/damage/hit2.ogg",9710394,6227],["assets/minecraft/sounds/damage/hit3.ogg",9716675,7660],["assets/minecraft/sounds/dig/cloth1.ogg",9724388,4832],["assets/minecraft/sounds/dig/cloth2.ogg",9729273,4862],["assets/minecraft/sounds/dig/cloth3.ogg",9734188,4897],["assets/minecraft/sounds/dig/cloth4.ogg",9739138,4844],["assets/minecraft/sounds/dig/coral1.ogg",9744035,15927],["assets/minecraft/sounds/dig/coral2.ogg",9760015,15406],["assets/minecraft/sounds/dig/coral3.ogg",9775474,19164],["assets/minecraft/sounds/dig/coral4.ogg",9794691,15066],["assets/minecraft/sounds/dig/grass1.ogg",9809810,7468],["assets/minecraft/sounds/dig/grass2.ogg",9817331,7691],["assets/minecraft/sounds/dig/grass3.ogg",9825075,7194],["assets/minecraft/sounds/dig/grass4.ogg",9832322,7163],["assets/minecraft/sounds/dig/gravel1.ogg",9839539,6851],["assets/minecraft/sounds/dig/gravel2.ogg",9846444,7501],["assets/minecraft/sounds/dig/gravel3.ogg",9853999,6905],["assets/minecraft/sounds/dig/gravel4.ogg",9860958,6728],["assets/minecraft/sounds/dig/sand1.ogg",9867738,5543],["assets/minecraft/sounds/dig/sand2.ogg",9873333,5553],["assets/minecraft/sounds/dig/sand3.ogg",9878938,5552],["assets/minecraft/sounds/dig/sand4.ogg",9884542,5491],["assets/minecraft/sounds/dig/snow1.ogg",9890085,6532],["assets/minecraft/sounds/dig/snow2.ogg",9896669,6567],["assets/minecraft/sounds/dig/snow3.ogg",9903288,6540],["assets/minecraft/sounds/dig/snow4.ogg",9909880,6501],["assets/minecraft/sounds/dig/stone1.ogg",9916434,6695],["assets/minecraft/sounds/dig/stone2.ogg",9923182,6728],["assets/minecraft/sounds/dig/stone3.ogg",9929963,6627],["assets/minecraft/sounds/dig/stone4.ogg",9936643,6516],["assets/minecraft/sounds/dig/wet_grass1.ogg",9943216,12296],["assets/minecraft/sounds/dig/wet_grass2.ogg",9955569,15031],["assets/minecraft/sounds/dig/wet_grass3.ogg",9970657,16352],["assets/minecraft/sounds/dig/wet_grass4.ogg",9987066,13200],["assets/minecraft/sounds/dig/wood1.ogg",10000318,6541],["assets/minecraft/sounds/dig/wood2.ogg",10006911,6294],["assets/minecraft/sounds/dig/wood3.ogg",10013257,6604],["assets/minecraft/sounds/dig/wood4.ogg",10019913,6817],["assets/minecraft/sounds/enchant/thorns/hit1.ogg",10026792,6662],["assets/minecraft/sounds/enchant/thorns/hit2.ogg",10033516,7228],["assets/minecraft/sounds/enchant/thorns/hit3.ogg",10040806,7976],["assets/minecraft/sounds/enchant/thorns/hit4.ogg",10048844,8269],["assets/minecraft/sounds/entity/armorstand/break1.ogg",10057180,7891],["assets/minecraft/sounds/entity/armorstand/break2.ogg",10065138,6862],["assets/minecraft/sounds/entity/armorstand/break3.ogg",10072067,6713],["assets/minecraft/sounds/entity/armorstand/break4.ogg",10078847,6292],["assets/minecraft/sounds/entity/armorstand/hit1.ogg",10085204,7423],["assets/minecraft/sounds/entity/armorstand/hit2.ogg",10092692,6503],["assets/minecraft/sounds/entity/armorstand/hit3.ogg",10099260,6075],["assets/minecraft/sounds/entity/armorstand/hit4.ogg",10105400,6078],["assets/minecraft/sounds/entity/boat/paddle_land1.ogg",10111545,7729],["assets/minecraft/sounds/entity/boat/paddle_land2.ogg",10119341,8564],["assets/minecraft/sounds/entity/boat/paddle_land3.ogg",10127972,9190],["assets/minecraft/sounds/entity/boat/paddle_land4.ogg",10137229,10194],["assets/minecraft/sounds/entity/boat/paddle_land5.ogg",10147490,9302],["assets/minecraft/sounds/entity/boat/paddle_land6.ogg",10156859,10157],["assets/minecraft/sounds/entity/boat/paddle_water1.ogg",10167084,11088],["assets/minecraft/sounds/entity/boat/paddle_water2.ogg",10178240,10525],["assets/minecraft/sounds/entity/boat/paddle_water3.ogg",10188833,12560],["assets/minecraft/sounds/entity/boat/paddle_water4.ogg",10201461,12127],["assets/minecraft/sounds/entity/boat/paddle_water5.ogg",10213656,14006],["assets/minecraft/sounds/entity/boat/paddle_water6.ogg",10227730,12755],["assets/minecraft/sounds/entity/boat/paddle_water7.ogg",10240553,10165],["assets/minecraft/sounds/entity/boat/paddle_water8.ogg",10250786,11071],["assets/minecraft/sounds/entity/bobber/castfast.ogg",10261922,6791],["assets/minecraft/sounds/entity/bobber/retrieve1.ogg",10268779,6788],["assets/minecraft/sounds/entity/bobber/retrieve2.ogg",10275633,7034],["assets/minecraft/sounds/entity/bobber/retrieve3.ogg",10282733,4784],["assets/minecraft/sounds/entity/cow/milk1.ogg",10287576,14489],["assets/minecraft/sounds/entity/cow/milk2.ogg",10302124,13302],["assets/minecraft/sounds/entity/cow/milk3.ogg",10315485,13332],["assets/minecraft/sounds/entity/endereye/dead1.ogg",10328881,20829],["assets/minecraft/sounds/entity/endereye/dead2.ogg",10349774,21900],["assets/minecraft/sounds/entity/endereye/endereye_launch1.ogg",10371749,16925],["assets/minecraft/sounds/entity/endereye/endereye_launch2.ogg",10388749,16007],["assets/minecraft/sounds/entity/fish/flop1.ogg",10404816,14125],["assets/minecraft/sounds/entity/fish/flop2.ogg",10419001,15242],["assets/minecraft/sounds/entity/fish/flop3.ogg",10434303,11320],["assets/minecraft/sounds/entity/fish/flop4.ogg",10445683,12102],["assets/minecraft/sounds/entity/fish/hurt1.ogg",10457845,17697],["assets/minecraft/sounds/entity/fish/hurt2.ogg",10475602,19945],["assets/minecraft/sounds/entity/fish/hurt3.ogg",10495607,13973],["assets/minecraft/sounds/entity/fish/hurt4.ogg",10509640,21995],["assets/minecraft/sounds/entity/fish/swim1.ogg",10531695,9227],["assets/minecraft/sounds/entity/fish/swim2.ogg",10540982,9540],["assets/minecraft/sounds/entity/fish/swim3.ogg",10550582,9868],["assets/minecraft/sounds/entity/fish/swim4.ogg",10560510,7836],["assets/minecraft/sounds/entity/fish/swim5.ogg",10568406,26205],["assets/minecraft/sounds/entity/fish/swim6.ogg",10594671,33056],["assets/minecraft/sounds/entity/fish/swim7.ogg",10627787,29823],["assets/minecraft/sounds/entity/guardian/ambient1.ogg",10657677,15061],["assets/minecraft/sounds/entity/guardian/ambient2.ogg",10672805,14776],["assets/minecraft/sounds/entity/guardian/ambient3.ogg",10687648,13395],["assets/minecraft/sounds/entity/guardian/ambient4.ogg",10701110,12793],["assets/minecraft/sounds/entity/horse/eat1.ogg",10713963,8581],["assets/minecraft/sounds/entity/horse/eat2.ogg",10722604,6990],["assets/minecraft/sounds/entity/horse/eat3.ogg",10729654,7073],["assets/minecraft/sounds/entity/horse/eat4.ogg",10736787,7143],["assets/minecraft/sounds/entity/horse/eat5.ogg",10743990,6249],["assets/minecraft/sounds/entity/itemframe/add_item1.ogg",10750308,4404],["assets/minecraft/sounds/entity/itemframe/add_item2.ogg",10754781,4303],["assets/minecraft/sounds/entity/itemframe/add_item3.ogg",10759153,4488],["assets/minecraft/sounds/entity/itemframe/add_item4.ogg",10763710,4581],["assets/minecraft/sounds/entity/itemframe/break1.ogg",10768357,4907],["assets/minecraft/sounds/entity/itemframe/break2.ogg",10773330,4980],["assets/minecraft/sounds/entity/itemframe/break3.ogg",10778376,4956],["assets/minecraft/sounds/entity/itemframe/place1.ogg",10783398,5362],["assets/minecraft/sounds/entity/itemframe/place2.ogg",10788826,5009],["assets/minecraft/sounds/entity/itemframe/place3.ogg",10793901,5218],["assets/minecraft/sounds/entity/itemframe/place4.ogg",10799185,4542],["assets/minecraft/sounds/entity/itemframe/remove_item1.ogg",10803799,4179],["assets/minecraft/sounds/entity/itemframe/remove_item2.ogg",10808050,4439],["assets/minecraft/sounds/entity/itemframe/remove_item3.ogg",10812561,4347],["assets/minecraft/sounds/entity/itemframe/remove_item4.ogg",10816980,4311],["assets/minecraft/sounds/entity/itemframe/rotate_item1.ogg",10821363,4097],["assets/minecraft/sounds/entity/itemframe/rotate_item2.ogg",10825532,4004],["assets/minecraft/sounds/entity/itemframe/rotate_item3.ogg",10829608,4021],["assets/minecraft/sounds/entity/itemframe/rotate_item4.ogg",10833701,4075],["assets/minecraft/sounds/entity/leashknot/break1.ogg",10837842,6632],["assets/minecraft/sounds/entity/leashknot/break2.ogg",10844540,7237],["assets/minecraft/sounds/entity/leashknot/break3.ogg",10851843,7741],["assets/minecraft/sounds/entity/leashknot/place1.ogg",10859650,6186],["assets/minecraft/sounds/entity/leashknot/place2.ogg",10865902,5924],["assets/minecraft/sounds/entity/leashknot/place3.ogg",10871892,6367],["assets/minecraft/sounds/entity/painting/break1.ogg",10878324,5644],["assets/minecraft/sounds/entity/painting/break2.ogg",10884033,5380],["assets/minecraft/sounds/entity/painting/break3.ogg",10889478,5225],["assets/minecraft/sounds/entity/painting/place1.ogg",10894768,4609],["assets/minecraft/sounds/entity/painting/place2.ogg",10899442,4720],["assets/minecraft/sounds/entity/painting/place3.ogg",10904227,4708],["assets/minecraft/sounds/entity/painting/place4.ogg",10909000,4920],["assets/minecraft/sounds/entity/player/attack/crit1.ogg",10913989,8223],["assets/minecraft/sounds/entity/player/attack/crit2.ogg",10922281,9783],["assets/minecraft/sounds/entity/player/attack/crit3.ogg",10932133,8273],["assets/minecraft/sounds/entity/player/attack/knockback1.ogg",10940480,8148],["assets/minecraft/sounds/entity/player/attack/knockback2.ogg",10948702,7428],["assets/minecraft/sounds/entity/player/attack/knockback3.ogg",10956204,8234],["assets/minecraft/sounds/entity/player/attack/knockback4.ogg",10964512,8442],["assets/minecraft/sounds/entity/player/attack/strong1.ogg",10973025,5194],["assets/minecraft/sounds/entity/player/attack/strong2.ogg",10978290,5782],["assets/minecraft/sounds/entity/player/attack/strong3.ogg",10984143,5252],["assets/minecraft/sounds/entity/player/attack/strong4.ogg",10989466,5460],["assets/minecraft/sounds/entity/player/attack/strong5.ogg",10994997,5664],["assets/minecraft/sounds/entity/player/attack/strong6.ogg",11000732,5122],["assets/minecraft/sounds/entity/player/attack/sweep1.ogg",11005924,5546],["assets/minecraft/sounds/entity/player/attack/sweep2.ogg",11011540,5398],["assets/minecraft/sounds/entity/player/attack/sweep3.ogg",11017008,5238],["assets/minecraft/sounds/entity/player/attack/sweep4.ogg",11022316,4969],["assets/minecraft/sounds/entity/player/attack/sweep5.ogg",11027355,5329],["assets/minecraft/sounds/entity/player/attack/sweep6.ogg",11032754,5117],["assets/minecraft/sounds/entity/player/attack/sweep7.ogg",11037941,5515],["assets/minecraft/sounds/entity/player/attack/weak1.ogg",11043525,4337],["assets/minecraft/sounds/entity/player/attack/weak2.ogg",11047931,4260],["assets/minecraft/sounds/entity/player/attack/weak3.ogg",11052260,4463],["assets/minecraft/sounds/entity/player/attack/weak4.ogg",11056792,4525],["assets/minecraft/sounds/entity/player/hurt/berrybush_hurt1.ogg",11061394,4974],["assets/minecraft/sounds/entity/player/hurt/berrybush_hurt2.ogg",11066445,5310],["assets/minecraft/sounds/entity/player/hurt/drown1.ogg",11071823,12495],["assets/minecraft/sounds/entity/player/hurt/drown2.ogg",11084386,12677],["assets/minecraft/sounds/entity/player/hurt/drown3.ogg",11097131,9420],["assets/minecraft/sounds/entity/player/hurt/drown4.ogg",11106619,13406],["assets/minecraft/sounds/entity/player/hurt/fire_hurt1.ogg",11120097,18677],["assets/minecraft/sounds/entity/player/hurt/fire_hurt2.ogg",11138846,16723],["assets/minecraft/sounds/entity/player/hurt/fire_hurt3.ogg",11155641,16619],["assets/minecraft/sounds/entity/pufferfish/blow_out1.ogg",11172330,16965],["assets/minecraft/sounds/entity/pufferfish/blow_out2.ogg",11189365,16726],["assets/minecraft/sounds/entity/pufferfish/blow_up1.ogg",11206160,11374],["assets/minecraft/sounds/entity/pufferfish/blow_up2.ogg",11217603,11791],["assets/minecraft/sounds/entity/pufferfish/death1.ogg",11229461,19780],["assets/minecraft/sounds/entity/pufferfish/death2.ogg",11249308,22353],["assets/minecraft/sounds/entity/pufferfish/flop1.ogg",11271727,18101],["assets/minecraft/sounds/entity/pufferfish/flop2.ogg",11289894,17795],["assets/minecraft/sounds/entity/pufferfish/flop3.ogg",11307755,15913],["assets/minecraft/sounds/entity/pufferfish/flop4.ogg",11323734,16456],["assets/minecraft/sounds/entity/pufferfish/hurt1.ogg",11340256,19849],["assets/minecraft/sounds/entity/pufferfish/hurt2.ogg",11360171,19182],["assets/minecraft/sounds/entity/pufferfish/sting1.ogg",11379420,36392],["assets/minecraft/sounds/entity/pufferfish/sting2.ogg",11415879,36896],["assets/minecraft/sounds/entity/rabbit/attack1.ogg",11452839,7443],["assets/minecraft/sounds/entity/rabbit/attack2.ogg",11460346,7268],["assets/minecraft/sounds/entity/rabbit/attack3.ogg",11467678,9299],["assets/minecraft/sounds/entity/rabbit/attack4.ogg",11477041,8857],["assets/minecraft/sounds/entity/shulker/ambient1.ogg",11485964,7078],["assets/minecraft/sounds/entity/shulker/ambient2.ogg",11493108,7333],["assets/minecraft/sounds/entity/shulker/ambient3.ogg",11500507,6148],["assets/minecraft/sounds/entity/shulker/ambient4.ogg",11506721,7371],["assets/minecraft/sounds/entity/shulker/ambient5.ogg",11514158,7116],["assets/minecraft/sounds/entity/shulker/ambient6.ogg",11521340,7554],["assets/minecraft/sounds/entity/shulker/ambient7.ogg",11528960,8240],["assets/minecraft/sounds/entity/shulker/close1.ogg",11537264,5475],["assets/minecraft/sounds/entity/shulker/close2.ogg",11542803,5343],["assets/minecraft/sounds/entity/shulker/close3.ogg",11548210,5431],["assets/minecraft/sounds/entity/shulker/close4.ogg",11553705,5179],["assets/minecraft/sounds/entity/shulker/close5.ogg",11558948,5376],["assets/minecraft/sounds/entity/shulker/death1.ogg",11564388,13893],["assets/minecraft/sounds/entity/shulker/death2.ogg",11578345,11278],["assets/minecraft/sounds/entity/shulker/death3.ogg",11589687,9857],["assets/minecraft/sounds/entity/shulker/death4.ogg",11599608,11596],["assets/minecraft/sounds/entity/shulker/hurt1.ogg",11611267,5465],["assets/minecraft/sounds/entity/shulker/hurt2.ogg",11616795,6371],["assets/minecraft/sounds/entity/shulker/hurt3.ogg",11623229,6445],["assets/minecraft/sounds/entity/shulker/hurt4.ogg",11629737,6044],["assets/minecraft/sounds/entity/shulker/hurt_closed1.ogg",11635851,4583],["assets/minecraft/sounds/entity/shulker/hurt_closed2.ogg",11640504,4958],["assets/minecraft/sounds/entity/shulker/hurt_closed3.ogg",11645532,4602],["assets/minecraft/sounds/entity/shulker/hurt_closed4.ogg",11650204,4779],["assets/minecraft/sounds/entity/shulker/hurt_closed5.ogg",11655053,4760],["assets/minecraft/sounds/entity/shulker/open1.ogg",11659876,5471],["assets/minecraft/sounds/entity/shulker/open2.ogg",11665410,5110],["assets/minecraft/sounds/entity/shulker/open3.ogg",11670583,5169],["assets/minecraft/sounds/entity/shulker/open4.ogg",11675815,5045],["assets/minecraft/sounds/entity/shulker/open5.ogg",11680923,5239],["assets/minecraft/sounds/entity/shulker/shoot1.ogg",11686226,15040],["assets/minecraft/sounds/entity/shulker/shoot2.ogg",11701330,14269],["assets/minecraft/sounds/entity/shulker/shoot3.ogg",11715663,14203],["assets/minecraft/sounds/entity/shulker/shoot4.ogg",11729930,15748],["assets/minecraft/sounds/entity/shulker_bullet/hit1.ogg",11745747,11384],["assets/minecraft/sounds/entity/shulker_bullet/hit2.ogg",11757200,11186],["assets/minecraft/sounds/entity/shulker_bullet/hit3.ogg",11768455,11880],["assets/minecraft/sounds/entity/shulker_bullet/hit4.ogg",11780404,9074],["assets/minecraft/sounds/entity/snowman/death1.ogg",11789542,10362],["assets/minecraft/sounds/entity/snowman/death2.ogg",11799968,10107],["assets/minecraft/sounds/entity/snowman/death3.ogg",11810139,9110],["assets/minecraft/sounds/entity/snowman/hurt1.ogg",11819312,6628],["assets/minecraft/sounds/entity/snowman/hurt2.ogg",11826003,7087],["assets/minecraft/sounds/entity/snowman/hurt3.ogg",11833153,6335],["assets/minecraft/sounds/entity/squid/ambient1.ogg",11839552,10437],["assets/minecraft/sounds/entity/squid/ambient2.ogg",11850053,9344],["assets/minecraft/sounds/entity/squid/ambient3.ogg",11859461,9839],["assets/minecraft/sounds/entity/squid/ambient4.ogg",11869364,7540],["assets/minecraft/sounds/entity/squid/ambient5.ogg",11876968,10575],["assets/minecraft/sounds/entity/squid/death1.ogg",11887605,13305],["assets/minecraft/sounds/entity/squid/death2.ogg",11900972,13796],["assets/minecraft/sounds/entity/squid/death3.ogg",11914830,11042],["assets/minecraft/sounds/entity/squid/hurt1.ogg",11925933,8234],["assets/minecraft/sounds/entity/squid/hurt2.ogg",11934228,6866],["assets/minecraft/sounds/entity/squid/hurt3.ogg",11941155,6808],["assets/minecraft/sounds/entity/squid/hurt4.ogg",11948024,6514],["assets/minecraft/sounds/entity/squid/squirt1.ogg",11954601,37061],["assets/minecraft/sounds/entity/squid/squirt2.ogg",11991725,41307],["assets/minecraft/sounds/entity/squid/squirt3.ogg",12033095,48085],["assets/minecraft/sounds/entity/witch/ambient1.ogg",12081244,11349],["assets/minecraft/sounds/entity/witch/ambient2.ogg",12092657,10091],["assets/minecraft/sounds/entity/witch/ambient3.ogg",12102812,12280],["assets/minecraft/sounds/entity/witch/ambient4.ogg",12115156,12035],["assets/minecraft/sounds/entity/witch/ambient5.ogg",12127255,6694],["assets/minecraft/sounds/entity/witch/celebrate.ogg",12134014,35826],["assets/minecraft/sounds/entity/witch/death1.ogg",12169902,10591],["assets/minecraft/sounds/entity/witch/death2.ogg",12180555,10038],["assets/minecraft/sounds/entity/witch/death3.ogg",12190655,7754],["assets/minecraft/sounds/entity/witch/drink1.ogg",12198471,6169],["assets/minecraft/sounds/entity/witch/drink2.ogg",12204702,6707],["assets/minecraft/sounds/entity/witch/drink3.ogg",12211471,6060],["assets/minecraft/sounds/entity/witch/drink4.ogg",12217593,6411],["assets/minecraft/sounds/entity/witch/hurt1.ogg",12224065,6433],["assets/minecraft/sounds/entity/witch/hurt2.ogg",12230559,6869],["assets/minecraft/sounds/entity/witch/hurt3.ogg",12237489,6834],["assets/minecraft/sounds/entity/witch/throw1.ogg",12244385,4747],["assets/minecraft/sounds/entity/witch/throw2.ogg",12249194,4652],["assets/minecraft/sounds/entity/witch/throw3.ogg",12253908,5137],["assets/minecraft/sounds/event/raid/raidhorn_01.ogg",12259110,23484],["assets/minecraft/sounds/event/raid/raidhorn_02.ogg",12282659,22430],["assets/minecraft/sounds/event/raid/raidhorn_03.ogg",12305154,20343],["assets/minecraft/sounds/event/raid/raidhorn_04.ogg",12325562,20988],["assets/minecraft/sounds/fire/fire.ogg",12346602,28689],["assets/minecraft/sounds/fire/ignite.ogg",12375345,6418],["assets/minecraft/sounds/fireworks/blast1.ogg",12381822,11071],["assets/minecraft/sounds/fireworks/blast_far1.ogg",12392956,14727],["assets/minecraft/sounds/fireworks/largeblast1.ogg",12407747,17306],["assets/minecraft/sounds/fireworks/largeblast_far1.ogg",12425121,21914],["assets/minecraft/sounds/fireworks/launch1.ogg",12447095,15598],["assets/minecraft/sounds/fireworks/twinkle1.ogg",12462754,14328],["assets/minecraft/sounds/fireworks/twinkle_far1.ogg",12477147,23987],["assets/minecraft/sounds/item/armor/equip_chain1.ogg",12501200,6380],["assets/minecraft/sounds/item/armor/equip_chain2.ogg",12507646,7070],["assets/minecraft/sounds/item/armor/equip_chain3.ogg",12514782,7108],["assets/minecraft/sounds/item/armor/equip_chain4.ogg",12521956,7230],["assets/minecraft/sounds/item/armor/equip_chain5.ogg",12529252,5970],["assets/minecraft/sounds/item/armor/equip_chain6.ogg",12535288,7175],["assets/minecraft/sounds/item/armor/equip_diamond1.ogg",12542531,7591],["assets/minecraft/sounds/item/armor/equip_diamond2.ogg",12550190,7142],["assets/minecraft/sounds/item/armor/equip_diamond3.ogg",12557400,7036],["assets/minecraft/sounds/item/armor/equip_diamond4.ogg",12564504,7190],["assets/minecraft/sounds/item/armor/equip_diamond5.ogg",12571762,6211],["assets/minecraft/sounds/item/armor/equip_diamond6.ogg",12578041,7060],["assets/minecraft/sounds/item/armor/equip_generic1.ogg",12585169,5157],["assets/minecraft/sounds/item/armor/equip_generic2.ogg",12590394,5529],["assets/minecraft/sounds/item/armor/equip_generic3.ogg",12595991,5393],["assets/minecraft/sounds/item/armor/equip_generic4.ogg",12601452,5393],["assets/minecraft/sounds/item/armor/equip_generic5.ogg",12606913,5542],["assets/minecraft/sounds/item/armor/equip_generic6.ogg",12612523,6122],["assets/minecraft/sounds/item/armor/equip_gold1.ogg",12618710,6789],["assets/minecraft/sounds/item/armor/equip_gold2.ogg",12625564,6578],["assets/minecraft/sounds/item/armor/equip_gold3.ogg",12632207,7272],["assets/minecraft/sounds/item/armor/equip_gold4.ogg",12639544,7217],["assets/minecraft/sounds/item/armor/equip_gold5.ogg",12646826,6085],["assets/minecraft/sounds/item/armor/equip_gold6.ogg",12652976,7173],["assets/minecraft/sounds/item/armor/equip_iron1.ogg",12660214,7470],["assets/minecraft/sounds/item/armor/equip_iron2.ogg",12667749,7670],["assets/minecraft/sounds/item/armor/equip_iron3.ogg",12675484,8241],["assets/minecraft/sounds/item/armor/equip_iron4.ogg",12683790,7637],["assets/minecraft/sounds/item/armor/equip_iron5.ogg",12691492,7069],["assets/minecraft/sounds/item/armor/equip_iron6.ogg",12698626,7189],["assets/minecraft/sounds/item/armor/equip_leather1.ogg",12705883,6373],["assets/minecraft/sounds/item/armor/equip_leather2.ogg",12712324,6948],["assets/minecraft/sounds/item/armor/equip_leather3.ogg",12719340,6892],["assets/minecraft/sounds/item/armor/equip_leather4.ogg",12726300,7024],["assets/minecraft/sounds/item/armor/equip_leather5.ogg",12733392,5900],["assets/minecraft/sounds/item/armor/equip_leather6.ogg",12739360,6786],["assets/minecraft/sounds/item/axe/strip1.ogg",12746204,17928],["assets/minecraft/sounds/item/axe/strip2.ogg",12764190,15821],["assets/minecraft/sounds/item/axe/strip3.ogg",12780069,15856],["assets/minecraft/sounds/item/axe/strip4.ogg",12795983,21218],["assets/minecraft/sounds/item/book/close_put1.ogg",12817264,4702],["assets/minecraft/sounds/item/book/close_put2.ogg",12822029,4981],["assets/minecraft/sounds/item/book/open_flip1.ogg",12827073,6615],["assets/minecraft/sounds/item/book/open_flip2.ogg",12833751,6814],["assets/minecraft/sounds/item/book/open_flip3.ogg",12840628,6289],["assets/minecraft/sounds/item/bottle/drink_honey1.ogg",12846984,15128],["assets/minecraft/sounds/item/bottle/drink_honey2.ogg",12862179,12665],["assets/minecraft/sounds/item/bottle/drink_honey3.ogg",12874911,24582],["assets/minecraft/sounds/item/bottle/empty1.ogg",12899554,9020],["assets/minecraft/sounds/item/bottle/empty2.ogg",12908635,10977],["assets/minecraft/sounds/item/bottle/fill1.ogg",12919672,9133],["assets/minecraft/sounds/item/bottle/fill2.ogg",12928865,9303],["assets/minecraft/sounds/item/bottle/fill3.ogg",12938228,8921],["assets/minecraft/sounds/item/bottle/fill4.ogg",12947209,9331],["assets/minecraft/sounds/item/bottle/fill_dragonbreath1.ogg",12956613,8494],["assets/minecraft/sounds/item/bottle/fill_dragonbreath2.ogg",12965180,6829],["assets/minecraft/sounds/item/bucket/empty1.ogg",12972070,10498],["assets/minecraft/sounds/item/bucket/empty2.ogg",12982629,10277],["assets/minecraft/sounds/item/bucket/empty3.ogg",12992967,9888],["assets/minecraft/sounds/item/bucket/empty_fish1.ogg",13002921,36818],["assets/minecraft/sounds/item/bucket/empty_fish2.ogg",13039805,36653],["assets/minecraft/sounds/item/bucket/empty_fish3.ogg",13076524,44480],["assets/minecraft/sounds/item/bucket/empty_lava1.ogg",13121070,11764],["assets/minecraft/sounds/item/bucket/empty_lava2.ogg",13132900,13443],["assets/minecraft/sounds/item/bucket/empty_lava3.ogg",13146409,11774],["assets/minecraft/sounds/item/bucket/fill1.ogg",13158243,10900],["assets/minecraft/sounds/item/bucket/fill2.ogg",13169203,10441],["assets/minecraft/sounds/item/bucket/fill3.ogg",13179704,10844],["assets/minecraft/sounds/item/bucket/fill_fish1.ogg",13190613,29320],["assets/minecraft/sounds/item/bucket/fill_fish2.ogg",13219998,28747],["assets/minecraft/sounds/item/bucket/fill_fish3.ogg",13248810,28667],["assets/minecraft/sounds/item/bucket/fill_lava1.ogg",13277542,9211],["assets/minecraft/sounds/item/bucket/fill_lava2.ogg",13286818,9211],["assets/minecraft/sounds/item/bucket/fill_lava3.ogg",13296094,9278],["assets/minecraft/sounds/item/crossbow/loading_end.ogg",13305440,17496],["assets/minecraft/sounds/item/crossbow/loading_middle1.ogg",13323008,35797],["assets/minecraft/sounds/item/crossbow/loading_middle2.ogg",13358877,32825],["assets/minecraft/sounds/item/crossbow/loading_middle3.ogg",13391774,32058],["assets/minecraft/sounds/item/crossbow/loading_middle4.ogg",13423904,32271],["assets/minecraft/sounds/item/crossbow/loading_start.ogg",13456245,29990],["assets/minecraft/sounds/item/crossbow/quick_charge/quick1_1.ogg",13486313,27804],["assets/minecraft/sounds/item/crossbow/quick_charge/quick1_2.ogg",13514195,27056],["assets/minecraft/sounds/item/crossbow/quick_charge/quick1_3.ogg",13541329,27620],["assets/minecraft/sounds/item/crossbow/quick_charge/quick2_1.ogg",13569027,27033],["assets/minecraft/sounds/item/crossbow/quick_charge/quick2_2.ogg",13596138,26034],["assets/minecraft/sounds/item/crossbow/quick_charge/quick2_3.ogg",13622250,26680],["assets/minecraft/sounds/item/crossbow/quick_charge/quick3_1.ogg",13649008,25712],["assets/minecraft/sounds/item/crossbow/quick_charge/quick3_2.ogg",13674798,23901],["assets/minecraft/sounds/item/crossbow/quick_charge/quick3_3.ogg",13698777,25779],["assets/minecraft/sounds/item/crossbow/shoot1.ogg",13724619,15423],["assets/minecraft/sounds/item/crossbow/shoot2.ogg",13740105,16022],["assets/minecraft/sounds/item/crossbow/shoot3.ogg",13756190,16658],["assets/minecraft/sounds/item/elytra/elytra_loop.ogg",13772914,132727],["assets/minecraft/sounds/item/hoe/till1.ogg",13905698,5875],["assets/minecraft/sounds/item/hoe/till2.ogg",13911630,6022],["assets/minecraft/sounds/item/hoe/till3.ogg",13917709,5833],["assets/minecraft/sounds/item/hoe/till4.ogg",13923599,6544],["assets/minecraft/sounds/item/plant/crop1.ogg",13930202,17325],["assets/minecraft/sounds/item/plant/crop2.ogg",13947586,21903],["assets/minecraft/sounds/item/plant/crop3.ogg",13969548,18039],["assets/minecraft/sounds/item/plant/crop4.ogg",13987646,20711],["assets/minecraft/sounds/item/plant/crop5.ogg",14008416,22511],["assets/minecraft/sounds/item/plant/crop6.ogg",14030986,22350],["assets/minecraft/sounds/item/plant/netherwart1.ogg",14053401,17275],["assets/minecraft/sounds/item/plant/netherwart2.ogg",14070741,18489],["assets/minecraft/sounds/item/plant/netherwart3.ogg",14089295,18325],["assets/minecraft/sounds/item/plant/netherwart4.ogg",14107685,15043],["assets/minecraft/sounds/item/plant/netherwart5.ogg",14122793,13741],["assets/minecraft/sounds/item/plant/netherwart6.ogg",14136599,16029],["assets/minecraft/sounds/item/shield/block1.ogg",14152689,5951],["assets/minecraft/sounds/item/shield/block2.ogg",14158701,5396],["assets/minecraft/sounds/item/shield/block3.ogg",14164158,5915],["assets/minecraft/sounds/item/shield/block4.ogg",14170134,5656],["assets/minecraft/sounds/item/shield/block5.ogg",14175851,5763],["assets/minecraft/sounds/item/shovel/flatten1.ogg",14181677,6103],["assets/minecraft/sounds/item/shovel/flatten2.ogg",14187843,6290],["assets/minecraft/sounds/item/shovel/flatten3.ogg",14194196,6101],["assets/minecraft/sounds/item/shovel/flatten4.ogg",14200360,6671],["assets/minecraft/sounds/item/sweet_berries/pick_from_bush1.ogg",14207108,5356],["assets/minecraft/sounds/item/sweet_berries/pick_from_bush2.ogg",14212541,4936],["assets/minecraft/sounds/item/totem/use_totem.ogg",14217540,35952],["assets/minecraft/sounds/item/trident/ground_impact1.ogg",14253562,22063],["assets/minecraft/sounds/item/trident/ground_impact2.ogg",14275695,24837],["assets/minecraft/sounds/item/trident/ground_impact3.ogg",14300602,22058],["assets/minecraft/sounds/item/trident/ground_impact4.ogg",14322730,24996],["assets/minecraft/sounds/item/trident/pierce1.ogg",14347789,14388],["assets/minecraft/sounds/item/trident/pierce2.ogg",14362240,12676],["assets/minecraft/sounds/item/trident/pierce3.ogg",14374979,22245],["assets/minecraft/sounds/item/trident/return1.ogg",14397287,32834],["assets/minecraft/sounds/item/trident/return2.ogg",14430184,33267],["assets/minecraft/sounds/item/trident/return3.ogg",14463514,31350],["assets/minecraft/sounds/item/trident/riptide1.ogg",14494928,32809],["assets/minecraft/sounds/item/trident/riptide2.ogg",14527801,41429],["assets/minecraft/sounds/item/trident/riptide3.ogg",14569294,44730],["assets/minecraft/sounds/item/trident/throw1.ogg",14614086,15479],["assets/minecraft/sounds/item/trident/throw2.ogg",14629627,18685],["assets/minecraft/sounds/item/trident/thunder1.ogg",14648376,105598],["assets/minecraft/sounds/item/trident/thunder2.ogg",14754038,102271],["assets/minecraft/sounds/liquid/heavy_splash.ogg",14856371,83480],["assets/minecraft/sounds/liquid/lava.ogg",14939905,65328],["assets/minecraft/sounds/liquid/lavapop.ogg",15005290,5609],["assets/minecraft/sounds/liquid/splash.ogg",15010955,16702],["assets/minecraft/sounds/liquid/splash2.ogg",15027714,90299],["assets/minecraft/sounds/liquid/swim1.ogg",15118068,9227],["assets/minecraft/sounds/liquid/swim10.ogg",15127351,51067],["assets/minecraft/sounds/liquid/swim11.ogg",15178474,47598],["assets/minecraft/sounds/liquid/swim12.ogg",15226128,36181],["assets/minecraft/sounds/liquid/swim13.ogg",15262365,42722],["assets/minecraft/sounds/liquid/swim14.ogg",15305143,45222],["assets/minecraft/sounds/liquid/swim15.ogg",15350421,48602],["assets/minecraft/sounds/liquid/swim16.ogg",15399079,43310],["assets/minecraft/sounds/liquid/swim17.ogg",15442445,46073],["assets/minecraft/sounds/liquid/swim18.ogg",15488574,50020],["assets/minecraft/sounds/liquid/swim2.ogg",15538649,9540],["assets/minecraft/sounds/liquid/swim3.ogg",15548244,9868],["assets/minecraft/sounds/liquid/swim4.ogg",15558167,7836],["assets/minecraft/sounds/liquid/swim5.ogg",15566058,57135],["assets/minecraft/sounds/liquid/swim6.ogg",15623248,50147],["assets/minecraft/sounds/liquid/swim7.ogg",15673450,53312],["assets/minecraft/sounds/liquid/swim8.ogg",15726817,36550],["assets/minecraft/sounds/liquid/swim9.ogg",15763422,53348],["assets/minecraft/sounds/liquid/water.ogg",15816825,36329],["assets/minecraft/sounds/minecart/base.ogg",15853210,15354],["assets/minecraft/sounds/minecart/inside.ogg",15868622,57426],["assets/minecraft/sounds/mob/bat/death.ogg",15926104,8726],["assets/minecraft/sounds/mob/bat/hurt1.ogg",15934886,4878],["assets/minecraft/sounds/mob/bat/hurt2.ogg",15939820,5530],["assets/minecraft/sounds/mob/bat/hurt3.ogg",15945406,5249],["assets/minecraft/sounds/mob/bat/hurt4.ogg",15950711,5410],["assets/minecraft/sounds/mob/bat/idle1.ogg",15956177,5708],["assets/minecraft/sounds/mob/bat/idle2.ogg",15961941,4767],["assets/minecraft/sounds/mob/bat/idle3.ogg",15966764,4777],["assets/minecraft/sounds/mob/bat/idle4.ogg",15971597,5274],["assets/minecraft/sounds/mob/bat/loop.ogg",15976926,16510],["assets/minecraft/sounds/mob/bat/takeoff.ogg",15993494,8821],["assets/minecraft/sounds/mob/bee/aggressive1.ogg",16002377,117813],["assets/minecraft/sounds/mob/bee/aggressive2.ogg",16120252,153120],["assets/minecraft/sounds/mob/bee/aggressive3.ogg",16273434,155943],["assets/minecraft/sounds/mob/bee/death1.ogg",16429434,42684],["assets/minecraft/sounds/mob/bee/death2.ogg",16472175,33134],["assets/minecraft/sounds/mob/bee/hurt1.ogg",16505365,27682],["assets/minecraft/sounds/mob/bee/hurt2.ogg",16533103,26266],["assets/minecraft/sounds/mob/bee/hurt3.ogg",16559425,26222],["assets/minecraft/sounds/mob/bee/loop1.ogg",16585703,149030],["assets/minecraft/sounds/mob/bee/loop2.ogg",16734789,109270],["assets/minecraft/sounds/mob/bee/loop3.ogg",16844115,169418],["assets/minecraft/sounds/mob/bee/loop4.ogg",17013589,168138],["assets/minecraft/sounds/mob/bee/loop5.ogg",17181783,135880],["assets/minecraft/sounds/mob/bee/pollinate1.ogg",17317724,23044],["assets/minecraft/sounds/mob/bee/pollinate2.ogg",17340829,25585],["assets/minecraft/sounds/mob/bee/pollinate3.ogg",17366475,21488],["assets/minecraft/sounds/mob/bee/pollinate4.ogg",17388024,26508],["assets/minecraft/sounds/mob/bee/sting.ogg",17414588,21567],["assets/minecraft/sounds/mob/blaze/breathe1.ogg",17436216,22308],["assets/minecraft/sounds/mob/blaze/breathe2.ogg",17458585,22547],["assets/minecraft/sounds/mob/blaze/breathe3.ogg",17481193,21883],["assets/minecraft/sounds/mob/blaze/breathe4.ogg",17503137,22054],["assets/minecraft/sounds/mob/blaze/death.ogg",17525249,30155],["assets/minecraft/sounds/mob/blaze/hit1.ogg",17555461,7189],["assets/minecraft/sounds/mob/blaze/hit2.ogg",17562707,7356],["assets/minecraft/sounds/mob/blaze/hit3.ogg",17570120,7229],["assets/minecraft/sounds/mob/blaze/hit4.ogg",17577406,7383],["assets/minecraft/sounds/mob/cat/beg1.ogg",17584844,28751],["assets/minecraft/sounds/mob/cat/beg2.ogg",17613650,22714],["assets/minecraft/sounds/mob/cat/beg3.ogg",17636419,28604],["assets/minecraft/sounds/mob/cat/eat1.ogg",17665078,20890],["assets/minecraft/sounds/mob/cat/eat2.ogg",17686023,25356],["assets/minecraft/sounds/mob/cat/hiss1.ogg",17711435,35370],["assets/minecraft/sounds/mob/cat/hiss2.ogg",17746861,32637],["assets/minecraft/sounds/mob/cat/hiss3.ogg",17779554,32545],["assets/minecraft/sounds/mob/cat/hitt1.ogg",17812155,15890],["assets/minecraft/sounds/mob/cat/hitt2.ogg",17828101,20371],["assets/minecraft/sounds/mob/cat/hitt3.ogg",17848528,14801],["assets/minecraft/sounds/mob/cat/meow1.ogg",17863385,20642],["assets/minecraft/sounds/mob/cat/meow2.ogg",17884083,20212],["assets/minecraft/sounds/mob/cat/meow3.ogg",17904351,20995],["assets/minecraft/sounds/mob/cat/meow4.ogg",17925402,19971],["assets/minecraft/sounds/mob/cat/ocelot/death1.ogg",17945437,24124],["assets/minecraft/sounds/mob/cat/ocelot/death2.ogg",17969625,27403],["assets/minecraft/sounds/mob/cat/ocelot/death3.ogg",17997092,24638],["assets/minecraft/sounds/mob/cat/ocelot/idle1.ogg",18021793,16851],["assets/minecraft/sounds/mob/cat/ocelot/idle2.ogg",18038707,15533],["assets/minecraft/sounds/mob/cat/ocelot/idle3.ogg",18054303,13863],["assets/minecraft/sounds/mob/cat/ocelot/idle4.ogg",18068229,15794],["assets/minecraft/sounds/mob/cat/purr1.ogg",18084079,73875],["assets/minecraft/sounds/mob/cat/purr2.ogg",18158010,75484],["assets/minecraft/sounds/mob/cat/purr3.ogg",18233550,92888],["assets/minecraft/sounds/mob/cat/purreow1.ogg",18326497,28399],["assets/minecraft/sounds/mob/cat/purreow2.ogg",18354955,29297],["assets/minecraft/sounds/mob/cat/stray/idle1.ogg",18384314,15640],["assets/minecraft/sounds/mob/cat/stray/idle2.ogg",18400016,22401],["assets/minecraft/sounds/mob/cat/stray/idle3.ogg",18422479,25857],["assets/minecraft/sounds/mob/cat/stray/idle4.ogg",18448398,14782],["assets/minecraft/sounds/mob/chicken/hurt1.ogg",18463240,7740],["assets/minecraft/sounds/mob/chicken/hurt2.ogg",18471040,6177],["assets/minecraft/sounds/mob/chicken/plop.ogg",18477276,4680],["assets/minecraft/sounds/mob/chicken/say1.ogg",18482015,7956],["assets/minecraft/sounds/mob/chicken/say2.ogg",18490030,9476],["assets/minecraft/sounds/mob/chicken/say3.ogg",18499565,7080],["assets/minecraft/sounds/mob/chicken/step1.ogg",18506705,3702],["assets/minecraft/sounds/mob/chicken/step2.ogg",18510467,3838],["assets/minecraft/sounds/mob/cow/hurt1.ogg",18514361,7302],["assets/minecraft/sounds/mob/cow/hurt2.ogg",18521719,8430],["assets/minecraft/sounds/mob/cow/hurt3.ogg",18530205,8934],["assets/minecraft/sounds/mob/cow/say1.ogg",18539194,9714],["assets/minecraft/sounds/mob/cow/say2.ogg",18548963,13553],["assets/minecraft/sounds/mob/cow/say3.ogg",18562571,13330],["assets/minecraft/sounds/mob/cow/say4.ogg",18575956,12300],["assets/minecraft/sounds/mob/cow/step1.ogg",18588312,7411],["assets/minecraft/sounds/mob/cow/step2.ogg",18595779,7885],["assets/minecraft/sounds/mob/cow/step3.ogg",18603720,7923],["assets/minecraft/sounds/mob/cow/step4.ogg",18611699,7394],["assets/minecraft/sounds/mob/creeper/death.ogg",18619153,13005],["assets/minecraft/sounds/mob/creeper/say1.ogg",18632217,6647],["assets/minecraft/sounds/mob/creeper/say2.ogg",18638923,6768],["assets/minecraft/sounds/mob/creeper/say3.ogg",18645750,6787],["assets/minecraft/sounds/mob/creeper/say4.ogg",18652596,7111],["assets/minecraft/sounds/mob/dolphin/attack1.ogg",18659769,24351],["assets/minecraft/sounds/mob/dolphin/attack2.ogg",18684182,18738],["assets/minecraft/sounds/mob/dolphin/attack3.ogg",18702982,17098],["assets/minecraft/sounds/mob/dolphin/blowhole1.ogg",18720144,16687],["assets/minecraft/sounds/mob/dolphin/blowhole2.ogg",18736895,16631],["assets/minecraft/sounds/mob/dolphin/death1.ogg",18753587,29473],["assets/minecraft/sounds/mob/dolphin/death2.ogg",18783121,40485],["assets/minecraft/sounds/mob/dolphin/eat1.ogg",18823665,24196],["assets/minecraft/sounds/mob/dolphin/eat2.ogg",18847920,23215],["assets/minecraft/sounds/mob/dolphin/eat3.ogg",18871194,21822],["assets/minecraft/sounds/mob/dolphin/hurt1.ogg",18893076,19400],["assets/minecraft/sounds/mob/dolphin/hurt2.ogg",18912536,17044],["assets/minecraft/sounds/mob/dolphin/hurt3.ogg",18929640,19163],["assets/minecraft/sounds/mob/dolphin/idle1.ogg",18948863,9690],["assets/minecraft/sounds/mob/dolphin/idle2.ogg",18958613,14572],["assets/minecraft/sounds/mob/dolphin/idle3.ogg",18973245,22333],["assets/minecraft/sounds/mob/dolphin/idle4.ogg",18995638,21671],["assets/minecraft/sounds/mob/dolphin/idle5.ogg",19017369,13617],["assets/minecraft/sounds/mob/dolphin/idle6.ogg",19031046,26700],["assets/minecraft/sounds/mob/dolphin/idle_water1.ogg",19057812,30374],["assets/minecraft/sounds/mob/dolphin/idle_water10.ogg",19088253,66321],["assets/minecraft/sounds/mob/dolphin/idle_water2.ogg",19154640,45806],["assets/minecraft/sounds/mob/dolphin/idle_water3.ogg",19200512,39608],["assets/minecraft/sounds/mob/dolphin/idle_water4.ogg",19240186,74928],["assets/minecraft/sounds/mob/dolphin/idle_water5.ogg",19315180,55803],["assets/minecraft/sounds/mob/dolphin/idle_water6.ogg",19371049,36533],["assets/minecraft/sounds/mob/dolphin/idle_water7.ogg",19407648,17473],["assets/minecraft/sounds/mob/dolphin/idle_water8.ogg",19425187,13873],["assets/minecraft/sounds/mob/dolphin/idle_water9.ogg",19439126,38428],["assets/minecraft/sounds/mob/dolphin/jump1.ogg",19477614,46897],["assets/minecraft/sounds/mob/dolphin/jump2.ogg",19524571,45896],["assets/minecraft/sounds/mob/dolphin/jump3.ogg",19570527,52504],["assets/minecraft/sounds/mob/dolphin/play1.ogg",19623091,17064],["assets/minecraft/sounds/mob/dolphin/play2.ogg",19640215,28749],["assets/minecraft/sounds/mob/dolphin/splash1.ogg",19669026,44679],["assets/minecraft/sounds/mob/dolphin/splash2.ogg",19713767,44087],["assets/minecraft/sounds/mob/dolphin/splash3.ogg",19757916,70180],["assets/minecraft/sounds/mob/dolphin/swim1.ogg",19828156,44452],["assets/minecraft/sounds/mob/dolphin/swim2.ogg",19872668,48853],["assets/minecraft/sounds/mob/dolphin/swim3.ogg",19921581,32739],["assets/minecraft/sounds/mob/dolphin/swim4.ogg",19954380,29740],["assets/minecraft/sounds/mob/drowned/convert1.ogg",19984183,53644],["assets/minecraft/sounds/mob/drowned/convert2.ogg",20037890,42808],["assets/minecraft/sounds/mob/drowned/convert3.ogg",20080761,41306],["assets/minecraft/sounds/mob/drowned/death1.ogg",20122128,34616],["assets/minecraft/sounds/mob/drowned/death2.ogg",20156805,38169],["assets/minecraft/sounds/mob/drowned/hurt1.ogg",20195034,21367],["assets/minecraft/sounds/mob/drowned/hurt2.ogg",20216461,15544],["assets/minecraft/sounds/mob/drowned/hurt3.ogg",20232065,21258],["assets/minecraft/sounds/mob/drowned/idle1.ogg",20253383,61603],["assets/minecraft/sounds/mob/drowned/idle2.ogg",20315046,36258],["assets/minecraft/sounds/mob/drowned/idle3.ogg",20351364,58757],["assets/minecraft/sounds/mob/drowned/idle4.ogg",20410181,74311],["assets/minecraft/sounds/mob/drowned/idle5.ogg",20484552,52011],["assets/minecraft/sounds/mob/drowned/step1.ogg",20536623,33354],["assets/minecraft/sounds/mob/drowned/step2.ogg",20570037,29466],["assets/minecraft/sounds/mob/drowned/step3.ogg",20599563,29106],["assets/minecraft/sounds/mob/drowned/step4.ogg",20628729,30166],["assets/minecraft/sounds/mob/drowned/step5.ogg",20658955,41214],["assets/minecraft/sounds/mob/drowned/water/death1.ogg",20700236,36109],["assets/minecraft/sounds/mob/drowned/water/death2.ogg",20736412,40499],["assets/minecraft/sounds/mob/drowned/water/hurt1.ogg",20776977,27371],["assets/minecraft/sounds/mob/drowned/water/hurt2.ogg",20804414,18112],["assets/minecraft/sounds/mob/drowned/water/hurt3.ogg",20822592,21670],["assets/minecraft/sounds/mob/drowned/water/idle1.ogg",20844328,36970],["assets/minecraft/sounds/mob/drowned/water/idle2.ogg",20881364,50523],["assets/minecraft/sounds/mob/drowned/water/idle3.ogg",20931953,57346],["assets/minecraft/sounds/mob/drowned/water/idle4.ogg",20989365,67654],["assets/minecraft/sounds/mob/enderdragon/end.ogg",21057081,257102],["assets/minecraft/sounds/mob/enderdragon/growl1.ogg",21314248,26384],["assets/minecraft/sounds/mob/enderdragon/growl2.ogg",21340697,27101],["assets/minecraft/sounds/mob/enderdragon/growl3.ogg",21367863,27102],["assets/minecraft/sounds/mob/enderdragon/growl4.ogg",21395030,25574],["assets/minecraft/sounds/mob/enderdragon/hit1.ogg",21420667,11056],["assets/minecraft/sounds/mob/enderdragon/hit2.ogg",21431786,10880],["assets/minecraft/sounds/mob/enderdragon/hit3.ogg",21442729,11158],["assets/minecraft/sounds/mob/enderdragon/hit4.ogg",21453950,10812],["assets/minecraft/sounds/mob/enderdragon/wings1.ogg",21464827,10617],["assets/minecraft/sounds/mob/enderdragon/wings2.ogg",21475509,10481],["assets/minecraft/sounds/mob/enderdragon/wings3.ogg",21486055,10373],["assets/minecraft/sounds/mob/enderdragon/wings4.ogg",21496493,11702],["assets/minecraft/sounds/mob/enderdragon/wings5.ogg",21508260,11659],["assets/minecraft/sounds/mob/enderdragon/wings6.ogg",21519984,11150],["assets/minecraft/sounds/mob/endermen/death.ogg",21531195,16232],["assets/minecraft/sounds/mob/endermen/hit1.ogg",21547487,6883],["assets/minecraft/sounds/mob/endermen/hit2.ogg",21554430,6491],["assets/minecraft/sounds/mob/endermen/hit3.ogg",21560981,6564],["assets/minecraft/sounds/mob/endermen/hit4.ogg",21567605,5573],["assets/minecraft/sounds/mob/endermen/idle1.ogg",21573239,6793],["assets/minecraft/sounds/mob/endermen/idle2.ogg",21580093,8236],["assets/minecraft/sounds/mob/endermen/idle3.ogg",21588390,10073],["assets/minecraft/sounds/mob/endermen/idle4.ogg",21598524,11208],["assets/minecraft/sounds/mob/endermen/idle5.ogg",21609793,9108],["assets/minecraft/sounds/mob/endermen/portal.ogg",21618963,10010],["assets/minecraft/sounds/mob/endermen/portal2.ogg",21629036,7442],["assets/minecraft/sounds/mob/endermen/scream1.ogg",21636541,11231],["assets/minecraft/sounds/mob/endermen/scream2.ogg",21647835,11020],["assets/minecraft/sounds/mob/endermen/scream3.ogg",21658918,9843],["assets/minecraft/sounds/mob/endermen/scream4.ogg",21668824,10411],["assets/minecraft/sounds/mob/endermen/stare.ogg",21679296,127738],["assets/minecraft/sounds/mob/evocation_illager/cast1.ogg",21807104,20383],["assets/minecraft/sounds/mob/evocation_illager/cast2.ogg",21827557,17180],["assets/minecraft/sounds/mob/evocation_illager/celebrate.ogg",21844811,24223],["assets/minecraft/sounds/mob/evocation_illager/death1.ogg",21869105,7428],["assets/minecraft/sounds/mob/evocation_illager/death2.ogg",21876604,8336],["assets/minecraft/sounds/mob/evocation_illager/fangs.ogg",21885010,25652],["assets/minecraft/sounds/mob/evocation_illager/hurt1.ogg",21910732,5286],["assets/minecraft/sounds/mob/evocation_illager/hurt2.ogg",21916088,5264],["assets/minecraft/sounds/mob/evocation_illager/idle1.ogg",21921422,9105],["assets/minecraft/sounds/mob/evocation_illager/idle2.ogg",21930597,6601],["assets/minecraft/sounds/mob/evocation_illager/idle3.ogg",21937268,11726],["assets/minecraft/sounds/mob/evocation_illager/idle4.ogg",21949064,13518],["assets/minecraft/sounds/mob/evocation_illager/prepare_attack1.ogg",21962662,95577],["assets/minecraft/sounds/mob/evocation_illager/prepare_attack2.ogg",22058319,75594],["assets/minecraft/sounds/mob/evocation_illager/prepare_summon.ogg",22133992,32474],["assets/minecraft/sounds/mob/evocation_illager/prepare_wololo.ogg",22166545,21496],["assets/minecraft/sounds/mob/fox/aggro1.ogg",22188098,22620],["assets/minecraft/sounds/mob/fox/aggro2.ogg",22210775,21844],["assets/minecraft/sounds/mob/fox/aggro3.ogg",22232676,25036],["assets/minecraft/sounds/mob/fox/aggro4.ogg",22257769,23986],["assets/minecraft/sounds/mob/fox/aggro5.ogg",22281812,17133],["assets/minecraft/sounds/mob/fox/aggro6.ogg",22299002,28813],["assets/minecraft/sounds/mob/fox/aggro7.ogg",22327872,15504],["assets/minecraft/sounds/mob/fox/bite1.ogg",22343432,12182],["assets/minecraft/sounds/mob/fox/bite2.ogg",22355670,11016],["assets/minecraft/sounds/mob/fox/bite3.ogg",22366742,12143],["assets/minecraft/sounds/mob/fox/death1.ogg",22378942,13465],["assets/minecraft/sounds/mob/fox/death2.ogg",22392464,16058],["assets/minecraft/sounds/mob/fox/eat1.ogg",22408577,13830],["assets/minecraft/sounds/mob/fox/eat2.ogg",22422462,15147],["assets/minecraft/sounds/mob/fox/eat3.ogg",22437664,15390],["assets/minecraft/sounds/mob/fox/hurt1.ogg",22453110,10757],["assets/minecraft/sounds/mob/fox/hurt2.ogg",22463923,10759],["assets/minecraft/sounds/mob/fox/hurt3.ogg",22474738,9030],["assets/minecraft/sounds/mob/fox/hurt4.ogg",22483824,8989],["assets/minecraft/sounds/mob/fox/idle1.ogg",22492869,11312],["assets/minecraft/sounds/mob/fox/idle2.ogg",22504237,10743],["assets/minecraft/sounds/mob/fox/idle3.ogg",22515036,12774],["assets/minecraft/sounds/mob/fox/idle4.ogg",22527866,14705],["assets/minecraft/sounds/mob/fox/idle5.ogg",22542627,16031],["assets/minecraft/sounds/mob/fox/idle6.ogg",22558714,28197],["assets/minecraft/sounds/mob/fox/screech1.ogg",22586970,31424],["assets/minecraft/sounds/mob/fox/screech2.ogg",22618453,29568],["assets/minecraft/sounds/mob/fox/screech3.ogg",22648080,37124],["assets/minecraft/sounds/mob/fox/screech4.ogg",22685263,40696],["assets/minecraft/sounds/mob/fox/sleep1.ogg",22726016,34706],["assets/minecraft/sounds/mob/fox/sleep2.ogg",22760779,23596],["assets/minecraft/sounds/mob/fox/sleep3.ogg",22784432,36516],["assets/minecraft/sounds/mob/fox/sleep4.ogg",22821005,41799],["assets/minecraft/sounds/mob/fox/sleep5.ogg",22862861,29247],["assets/minecraft/sounds/mob/fox/sniff1.ogg",22892165,22166],["assets/minecraft/sounds/mob/fox/sniff2.ogg",22914388,24237],["assets/minecraft/sounds/mob/fox/sniff3.ogg",22938682,17024],["assets/minecraft/sounds/mob/fox/sniff4.ogg",22955763,16451],["assets/minecraft/sounds/mob/fox/spit1.ogg",22972270,12788],["assets/minecraft/sounds/mob/fox/spit2.ogg",22985114,12051],["assets/minecraft/sounds/mob/fox/spit3.ogg",22997221,11216],["assets/minecraft/sounds/mob/ghast/affectionate_scream.ogg",23008509,9367],["assets/minecraft/sounds/mob/ghast/charge.ogg",23017935,13415],["assets/minecraft/sounds/mob/ghast/death.ogg",23031408,26853],["assets/minecraft/sounds/mob/ghast/fireball4.ogg",23058323,8535],["assets/minecraft/sounds/mob/ghast/moan1.ogg",23066916,7986],["assets/minecraft/sounds/mob/ghast/moan2.ogg",23074960,8909],["assets/minecraft/sounds/mob/ghast/moan3.ogg",23083927,8925],["assets/minecraft/sounds/mob/ghast/moan4.ogg",23092910,9393],["assets/minecraft/sounds/mob/ghast/moan5.ogg",23102361,14107],["assets/minecraft/sounds/mob/ghast/moan6.ogg",23116526,18305],["assets/minecraft/sounds/mob/ghast/moan7.ogg",23134889,9222],["assets/minecraft/sounds/mob/ghast/scream1.ogg",23144171,10828],["assets/minecraft/sounds/mob/ghast/scream2.ogg",23155059,11455],["assets/minecraft/sounds/mob/ghast/scream3.ogg",23166574,9399],["assets/minecraft/sounds/mob/ghast/scream4.ogg",23176033,12220],["assets/minecraft/sounds/mob/ghast/scream5.ogg",23188313,11650],["assets/minecraft/sounds/mob/guardian/attack_loop.ogg",23200030,20633],["assets/minecraft/sounds/mob/guardian/curse.ogg",23220724,45792],["assets/minecraft/sounds/mob/guardian/elder_death.ogg",23266583,19980],["assets/minecraft/sounds/mob/guardian/elder_hit1.ogg",23286629,8461],["assets/minecraft/sounds/mob/guardian/elder_hit2.ogg",23295156,8392],["assets/minecraft/sounds/mob/guardian/elder_hit3.ogg",23303614,8631],["assets/minecraft/sounds/mob/guardian/elder_hit4.ogg",23312311,8680],["assets/minecraft/sounds/mob/guardian/elder_idle1.ogg",23321058,17095],["assets/minecraft/sounds/mob/guardian/elder_idle2.ogg",23338220,17437],["assets/minecraft/sounds/mob/guardian/elder_idle3.ogg",23355724,14673],["assets/minecraft/sounds/mob/guardian/elder_idle4.ogg",23370464,18822],["assets/minecraft/sounds/mob/guardian/flop1.ogg",23389347,7422],["assets/minecraft/sounds/mob/guardian/flop2.ogg",23396830,7355],["assets/minecraft/sounds/mob/guardian/flop3.ogg",23404246,6994],["assets/minecraft/sounds/mob/guardian/flop4.ogg",23411301,7371],["assets/minecraft/sounds/mob/guardian/guardian_death.ogg",23418742,15820],["assets/minecraft/sounds/mob/guardian/guardian_hit1.ogg",23434631,9257],["assets/minecraft/sounds/mob/guardian/guardian_hit2.ogg",23443957,9111],["assets/minecraft/sounds/mob/guardian/guardian_hit3.ogg",23453137,9363],["assets/minecraft/sounds/mob/guardian/guardian_hit4.ogg",23462569,9216],["assets/minecraft/sounds/mob/guardian/land_death.ogg",23471851,11255],["assets/minecraft/sounds/mob/guardian/land_hit1.ogg",23483171,12031],["assets/minecraft/sounds/mob/guardian/land_hit2.ogg",23495267,11089],["assets/minecraft/sounds/mob/guardian/land_hit3.ogg",23506421,11980],["assets/minecraft/sounds/mob/guardian/land_hit4.ogg",23518466,11180],["assets/minecraft/sounds/mob/guardian/land_idle1.ogg",23529712,6727],["assets/minecraft/sounds/mob/guardian/land_idle2.ogg",23536505,5579],["assets/minecraft/sounds/mob/guardian/land_idle3.ogg",23542150,6802],["assets/minecraft/sounds/mob/guardian/land_idle4.ogg",23549018,5687],["assets/minecraft/sounds/mob/horse/angry1.ogg",23554764,10409],["assets/minecraft/sounds/mob/horse/armor.ogg",23565231,15195],["assets/minecraft/sounds/mob/horse/breathe1.ogg",23580487,21884],["assets/minecraft/sounds/mob/horse/breathe2.ogg",23602432,19985],["assets/minecraft/sounds/mob/horse/breathe3.ogg",23622478,13441],["assets/minecraft/sounds/mob/horse/death.ogg",23635977,15184],["assets/minecraft/sounds/mob/horse/donkey/angry1.ogg",23651227,12515],["assets/minecraft/sounds/mob/horse/donkey/angry2.ogg",23663808,11133],["assets/minecraft/sounds/mob/horse/donkey/death.ogg",23675006,13955],["assets/minecraft/sounds/mob/horse/donkey/hit1.ogg",23689025,6952],["assets/minecraft/sounds/mob/horse/donkey/hit2.ogg",23696041,5948],["assets/minecraft/sounds/mob/horse/donkey/hit3.ogg",23702053,7500],["assets/minecraft/sounds/mob/horse/donkey/idle1.ogg",23709618,6269],["assets/minecraft/sounds/mob/horse/donkey/idle2.ogg",23715952,6299],["assets/minecraft/sounds/mob/horse/donkey/idle3.ogg",23722316,11079],["assets/minecraft/sounds/mob/horse/gallop1.ogg",23733455,8070],["assets/minecraft/sounds/mob/horse/gallop2.ogg",23741585,8360],["assets/minecraft/sounds/mob/horse/gallop3.ogg",23750005,7660],["assets/minecraft/sounds/mob/horse/gallop4.ogg",23757725,8320],["assets/minecraft/sounds/mob/horse/hit1.ogg",23766102,6014],["assets/minecraft/sounds/mob/horse/hit2.ogg",23772173,5924],["assets/minecraft/sounds/mob/horse/hit3.ogg",23778154,6227],["assets/minecraft/sounds/mob/horse/hit4.ogg",23784438,7133],["assets/minecraft/sounds/mob/horse/idle1.ogg",23791629,9846],["assets/minecraft/sounds/mob/horse/idle2.ogg",23801533,8699],["assets/minecraft/sounds/mob/horse/idle3.ogg",23810290,11142],["assets/minecraft/sounds/mob/horse/jump.ogg",23821489,7501],["assets/minecraft/sounds/mob/horse/land.ogg",23829047,9513],["assets/minecraft/sounds/mob/horse/leather.ogg",23838620,11577],["assets/minecraft/sounds/mob/horse/skeleton/death.ogg",23850264,19775],["assets/minecraft/sounds/mob/horse/skeleton/hit1.ogg",23870105,7647],["assets/minecraft/sounds/mob/horse/skeleton/hit2.ogg",23877818,7232],["assets/minecraft/sounds/mob/horse/skeleton/hit3.ogg",23885116,8687],["assets/minecraft/sounds/mob/horse/skeleton/hit4.ogg",23893869,8143],["assets/minecraft/sounds/mob/horse/skeleton/idle1.ogg",23902079,13016],["assets/minecraft/sounds/mob/horse/skeleton/idle2.ogg",23915162,9173],["assets/minecraft/sounds/mob/horse/skeleton/idle3.ogg",23924402,12129],["assets/minecraft/sounds/mob/horse/skeleton/water/gallop1.ogg",23936606,22494],["assets/minecraft/sounds/mob/horse/skeleton/water/gallop2.ogg",23959175,23592],["assets/minecraft/sounds/mob/horse/skeleton/water/gallop3.ogg",23982842,21719],["assets/minecraft/sounds/mob/horse/skeleton/water/gallop4.ogg",24004636,24196],["assets/minecraft/sounds/mob/horse/skeleton/water/idle1.ogg",24028905,40770],["assets/minecraft/sounds/mob/horse/skeleton/water/idle2.ogg",24069748,35951],["assets/minecraft/sounds/mob/horse/skeleton/water/idle3.ogg",24105772,45710],["assets/minecraft/sounds/mob/horse/skeleton/water/idle4.ogg",24151555,27394],["assets/minecraft/sounds/mob/horse/skeleton/water/idle5.ogg",24179022,33990],["assets/minecraft/sounds/mob/horse/skeleton/water/jump.ogg",24213084,22876],["assets/minecraft/sounds/mob/horse/skeleton/water/soft1.ogg",24236033,16765],["assets/minecraft/sounds/mob/horse/skeleton/water/soft2.ogg",24252871,15948],["assets/minecraft/sounds/mob/horse/skeleton/water/soft3.ogg",24268892,14193],["assets/minecraft/sounds/mob/horse/skeleton/water/soft4.ogg",24283158,15914],["assets/minecraft/sounds/mob/horse/skeleton/water/soft5.ogg",24299145,16697],["assets/minecraft/sounds/mob/horse/skeleton/water/soft6.ogg",24315915,15423],["assets/minecraft/sounds/mob/horse/soft1.ogg",24331396,6417],["assets/minecraft/sounds/mob/horse/soft2.ogg",24337871,6254],["assets/minecraft/sounds/mob/horse/soft3.ogg",24344183,6128],["assets/minecraft/sounds/mob/horse/soft4.ogg",24350369,7224],["assets/minecraft/sounds/mob/horse/soft5.ogg",24357651,7127],["assets/minecraft/sounds/mob/horse/soft6.ogg",24364836,6970],["assets/minecraft/sounds/mob/horse/wood1.ogg",24371864,8190],["assets/minecraft/sounds/mob/horse/wood2.ogg",24380112,7988],["assets/minecraft/sounds/mob/horse/wood3.ogg",24388158,6995],["assets/minecraft/sounds/mob/horse/wood4.ogg",24395211,6706],["assets/minecraft/sounds/mob/horse/wood5.ogg",24401975,7930],["assets/minecraft/sounds/mob/horse/wood6.ogg",24409963,8074],["assets/minecraft/sounds/mob/horse/zombie/death.ogg",24418102,23103],["assets/minecraft/sounds/mob/horse/zombie/hit1.ogg",24441269,8800],["assets/minecraft/sounds/mob/horse/zombie/hit2.ogg",24450133,6894],["assets/minecraft/sounds/mob/horse/zombie/hit3.ogg",24457091,7043],["assets/minecraft/sounds/mob/horse/zombie/hit4.ogg",24464198,8030],["assets/minecraft/sounds/mob/horse/zombie/idle1.ogg",24472293,13283],["assets/minecraft/sounds/mob/horse/zombie/idle2.ogg",24485641,13333],["assets/minecraft/sounds/mob/horse/zombie/idle3.ogg",24499039,12120],["assets/minecraft/sounds/mob/husk/convert1.ogg",24511219,53352],["assets/minecraft/sounds/mob/husk/convert2.ogg",24564631,55074],["assets/minecraft/sounds/mob/husk/death1.ogg",24619763,11994],["assets/minecraft/sounds/mob/husk/death2.ogg",24631815,14011],["assets/minecraft/sounds/mob/husk/hurt1.ogg",24645883,9935],["assets/minecraft/sounds/mob/husk/hurt2.ogg",24655875,10766],["assets/minecraft/sounds/mob/husk/idle1.ogg",24666698,15380],["assets/minecraft/sounds/mob/husk/idle2.ogg",24682135,19709],["assets/minecraft/sounds/mob/husk/idle3.ogg",24701901,21392],["assets/minecraft/sounds/mob/husk/step1.ogg",24723350,9073],["assets/minecraft/sounds/mob/husk/step2.ogg",24732480,9248],["assets/minecraft/sounds/mob/husk/step3.ogg",24741785,7752],["assets/minecraft/sounds/mob/husk/step4.ogg",24749594,9398],["assets/minecraft/sounds/mob/husk/step5.ogg",24759049,8791],["assets/minecraft/sounds/mob/illusion_illager/death1.ogg",24767910,12664],["assets/minecraft/sounds/mob/illusion_illager/death2.ogg",24780644,8140],["assets/minecraft/sounds/mob/illusion_illager/hurt1.ogg",24788853,5797],["assets/minecraft/sounds/mob/illusion_illager/hurt2.ogg",24794719,6477],["assets/minecraft/sounds/mob/illusion_illager/hurt3.ogg",24801265,5502],["assets/minecraft/sounds/mob/illusion_illager/idle1.ogg",24806836,10281],["assets/minecraft/sounds/mob/illusion_illager/idle2.ogg",24817186,7856],["assets/minecraft/sounds/mob/illusion_illager/idle3.ogg",24825111,8398],["assets/minecraft/sounds/mob/illusion_illager/idle4.ogg",24833578,11130],["assets/minecraft/sounds/mob/illusion_illager/mirror_move1.ogg",24844784,21588],["assets/minecraft/sounds/mob/illusion_illager/mirror_move2.ogg",24866448,29202],["assets/minecraft/sounds/mob/illusion_illager/prepare_blind.ogg",24895727,21564],["assets/minecraft/sounds/mob/illusion_illager/prepare_mirror.ogg",24917369,26409],["assets/minecraft/sounds/mob/irongolem/damage1.ogg",24943842,25132],["assets/minecraft/sounds/mob/irongolem/damage2.ogg",24969038,34503],["assets/minecraft/sounds/mob/irongolem/death.ogg",25003603,17766],["assets/minecraft/sounds/mob/irongolem/hit1.ogg",25021430,9479],["assets/minecraft/sounds/mob/irongolem/hit2.ogg",25030970,9140],["assets/minecraft/sounds/mob/irongolem/hit3.ogg",25040171,8947],["assets/minecraft/sounds/mob/irongolem/hit4.ogg",25049179,8686],["assets/minecraft/sounds/mob/irongolem/repair.ogg",25057928,27346],["assets/minecraft/sounds/mob/irongolem/throw.ogg",25085336,5316],["assets/minecraft/sounds/mob/irongolem/walk1.ogg",25090714,7064],["assets/minecraft/sounds/mob/irongolem/walk2.ogg",25097840,6945],["assets/minecraft/sounds/mob/irongolem/walk3.ogg",25104847,6883],["assets/minecraft/sounds/mob/irongolem/walk4.ogg",25111792,7021],["assets/minecraft/sounds/mob/llama/angry1.ogg",25118872,22707],["assets/minecraft/sounds/mob/llama/death1.ogg",25141638,8712],["assets/minecraft/sounds/mob/llama/death2.ogg",25150409,10071],["assets/minecraft/sounds/mob/llama/eat1.ogg",25160537,6546],["assets/minecraft/sounds/mob/llama/eat2.ogg",25167140,6950],["assets/minecraft/sounds/mob/llama/eat3.ogg",25174147,6407],["assets/minecraft/sounds/mob/llama/hurt1.ogg",25180612,16720],["assets/minecraft/sounds/mob/llama/hurt2.ogg",25197390,11844],["assets/minecraft/sounds/mob/llama/hurt3.ogg",25209292,15435],["assets/minecraft/sounds/mob/llama/idle1.ogg",25224785,8060],["assets/minecraft/sounds/mob/llama/idle2.ogg",25232903,13184],["assets/minecraft/sounds/mob/llama/idle3.ogg",25246145,6825],["assets/minecraft/sounds/mob/llama/idle4.ogg",25253028,6403],["assets/minecraft/sounds/mob/llama/idle5.ogg",25259489,13475],["assets/minecraft/sounds/mob/llama/spit1.ogg",25273022,7436],["assets/minecraft/sounds/mob/llama/spit2.ogg",25280516,6876],["assets/minecraft/sounds/mob/llama/step1.ogg",25287450,5802],["assets/minecraft/sounds/mob/llama/step2.ogg",25293310,5632],["assets/minecraft/sounds/mob/llama/step3.ogg",25299000,5313],["assets/minecraft/sounds/mob/llama/step4.ogg",25304371,5585],["assets/minecraft/sounds/mob/llama/step5.ogg",25310014,5701],["assets/minecraft/sounds/mob/llama/swag.ogg",25315772,8476],["assets/minecraft/sounds/mob/magmacube/big1.ogg",25324309,10917],["assets/minecraft/sounds/mob/magmacube/big2.ogg",25335287,7931],["assets/minecraft/sounds/mob/magmacube/big3.ogg",25343279,9436],["assets/minecraft/sounds/mob/magmacube/big4.ogg",25352776,9871],["assets/minecraft/sounds/mob/magmacube/jump1.ogg",25362709,12540],["assets/minecraft/sounds/mob/magmacube/jump2.ogg",25375311,12973],["assets/minecraft/sounds/mob/magmacube/jump3.ogg",25388346,12258],["assets/minecraft/sounds/mob/magmacube/jump4.ogg",25400666,12902],["assets/minecraft/sounds/mob/magmacube/small1.ogg",25413631,6269],["assets/minecraft/sounds/mob/magmacube/small2.ogg",25419963,5518],["assets/minecraft/sounds/mob/magmacube/small3.ogg",25425544,5314],["assets/minecraft/sounds/mob/magmacube/small4.ogg",25430921,5387],["assets/minecraft/sounds/mob/magmacube/small5.ogg",25436371,4826],["assets/minecraft/sounds/mob/mooshroom/convert1.ogg",25441262,57088],["assets/minecraft/sounds/mob/mooshroom/convert2.ogg",25498415,53249],["assets/minecraft/sounds/mob/mooshroom/eat1.ogg",25551725,14871],["assets/minecraft/sounds/mob/mooshroom/eat2.ogg",25566657,17828],["assets/minecraft/sounds/mob/mooshroom/eat3.ogg",25584546,13611],["assets/minecraft/sounds/mob/mooshroom/eat4.ogg",25598218,19656],["assets/minecraft/sounds/mob/mooshroom/milk1.ogg",25617936,13932],["assets/minecraft/sounds/mob/mooshroom/milk2.ogg",25631930,16629],["assets/minecraft/sounds/mob/mooshroom/milk3.ogg",25648621,12510],["assets/minecraft/sounds/mob/panda/aggressive/aggressive1.ogg",25661206,27558],["assets/minecraft/sounds/mob/panda/aggressive/aggressive2.ogg",25688839,23044],["assets/minecraft/sounds/mob/panda/aggressive/aggressive3.ogg",25711958,25267],["assets/minecraft/sounds/mob/panda/aggressive/aggressive4.ogg",25737300,27397],["assets/minecraft/sounds/mob/panda/bite1.ogg",25764755,16525],["assets/minecraft/sounds/mob/panda/bite2.ogg",25781338,13526],["assets/minecraft/sounds/mob/panda/bite3.ogg",25794922,16634],["assets/minecraft/sounds/mob/panda/cant_breed1.ogg",25811620,14014],["assets/minecraft/sounds/mob/panda/cant_breed2.ogg",25825698,12393],["assets/minecraft/sounds/mob/panda/cant_breed3.ogg",25838155,12930],["assets/minecraft/sounds/mob/panda/cant_breed4.ogg",25851149,17381],["assets/minecraft/sounds/mob/panda/cant_breed5.ogg",25868594,18264],["assets/minecraft/sounds/mob/panda/death1.ogg",25886917,21456],["assets/minecraft/sounds/mob/panda/death2.ogg",25908432,27098],["assets/minecraft/sounds/mob/panda/death3.ogg",25935589,23914],["assets/minecraft/sounds/mob/panda/death4.ogg",25959562,23290],["assets/minecraft/sounds/mob/panda/eat1.ogg",25982909,21122],["assets/minecraft/sounds/mob/panda/eat10.ogg",26004089,14803],["assets/minecraft/sounds/mob/panda/eat11.ogg",26018950,15818],["assets/minecraft/sounds/mob/panda/eat12.ogg",26034826,16186],["assets/minecraft/sounds/mob/panda/eat2.ogg",26051069,19144],["assets/minecraft/sounds/mob/panda/eat3.ogg",26070270,18863],["assets/minecraft/sounds/mob/panda/eat4.ogg",26089190,13364],["assets/minecraft/sounds/mob/panda/eat5.ogg",26102611,10361],["assets/minecraft/sounds/mob/panda/eat6.ogg",26113029,16185],["assets/minecraft/sounds/mob/panda/eat7.ogg",26129271,15397],["assets/minecraft/sounds/mob/panda/eat8.ogg",26144725,17121],["assets/minecraft/sounds/mob/panda/eat9.ogg",26161903,13146],["assets/minecraft/sounds/mob/panda/hurt1.ogg",26175107,16271],["assets/minecraft/sounds/mob/panda/hurt2.ogg",26191436,16822],["assets/minecraft/sounds/mob/panda/hurt3.ogg",26208316,15603],["assets/minecraft/sounds/mob/panda/hurt4.ogg",26223977,17937],["assets/minecraft/sounds/mob/panda/hurt5.ogg",26241972,13972],["assets/minecraft/sounds/mob/panda/hurt6.ogg",26256002,15945],["assets/minecraft/sounds/mob/panda/idle1.ogg",26272005,10319],["assets/minecraft/sounds/mob/panda/idle2.ogg",26282382,19521],["assets/minecraft/sounds/mob/panda/idle3.ogg",26301961,13001],["assets/minecraft/sounds/mob/panda/idle4.ogg",26315020,19150],["assets/minecraft/sounds/mob/panda/nosebreath1.ogg",26334234,13703],["assets/minecraft/sounds/mob/panda/nosebreath2.ogg",26348001,17186],["assets/minecraft/sounds/mob/panda/nosebreath3.ogg",26365251,15603],["assets/minecraft/sounds/mob/panda/pant1.ogg",26380912,17589],["assets/minecraft/sounds/mob/panda/pant2.ogg",26398559,18468],["assets/minecraft/sounds/mob/panda/pre_sneeze.ogg",26417090,14685],["assets/minecraft/sounds/mob/panda/sneeze1.ogg",26431835,13775],["assets/minecraft/sounds/mob/panda/sneeze2.ogg",26445670,15455],["assets/minecraft/sounds/mob/panda/sneeze3.ogg",26461185,19351],["assets/minecraft/sounds/mob/panda/step1.ogg",26480594,11607],["assets/minecraft/sounds/mob/panda/step2.ogg",26492259,12308],["assets/minecraft/sounds/mob/panda/step3.ogg",26504625,11193],["assets/minecraft/sounds/mob/panda/step4.ogg",26515876,11326],["assets/minecraft/sounds/mob/panda/step5.ogg",26527260,14001],["assets/minecraft/sounds/mob/panda/worried/worried1.ogg",26541330,23208],["assets/minecraft/sounds/mob/panda/worried/worried2.ogg",26564607,28403],["assets/minecraft/sounds/mob/panda/worried/worried3.ogg",26593079,32530],["assets/minecraft/sounds/mob/panda/worried/worried4.ogg",26625678,18222],["assets/minecraft/sounds/mob/panda/worried/worried5.ogg",26643969,23757],["assets/minecraft/sounds/mob/panda/worried/worried6.ogg",26667795,25377],["assets/minecraft/sounds/mob/parrot/death1.ogg",26693232,5768],["assets/minecraft/sounds/mob/parrot/death2.ogg",26699060,6391],["assets/minecraft/sounds/mob/parrot/death3.ogg",26705511,6987],["assets/minecraft/sounds/mob/parrot/death4.ogg",26712558,6884],["assets/minecraft/sounds/mob/parrot/eat1.ogg",26719500,6152],["assets/minecraft/sounds/mob/parrot/eat2.ogg",26725710,6198],["assets/minecraft/sounds/mob/parrot/eat3.ogg",26731966,6323],["assets/minecraft/sounds/mob/parrot/fly1.ogg",26738347,8156],["assets/minecraft/sounds/mob/parrot/fly2.ogg",26746561,8634],["assets/minecraft/sounds/mob/parrot/fly3.ogg",26755253,8746],["assets/minecraft/sounds/mob/parrot/fly4.ogg",26764057,8700],["assets/minecraft/sounds/mob/parrot/fly5.ogg",26772815,20923],["assets/minecraft/sounds/mob/parrot/fly6.ogg",26793796,16862],["assets/minecraft/sounds/mob/parrot/fly7.ogg",26810716,18701],["assets/minecraft/sounds/mob/parrot/fly8.ogg",26829475,18582],["assets/minecraft/sounds/mob/parrot/hurt1.ogg",26848116,4903],["assets/minecraft/sounds/mob/parrot/hurt2.ogg",26853078,5032],["assets/minecraft/sounds/mob/parrot/idle1.ogg",26858169,4770],["assets/minecraft/sounds/mob/parrot/idle2.ogg",26862998,4962],["assets/minecraft/sounds/mob/parrot/idle3.ogg",26868019,4782],["assets/minecraft/sounds/mob/parrot/idle4.ogg",26872860,5855],["assets/minecraft/sounds/mob/parrot/idle5.ogg",26878774,5082],["assets/minecraft/sounds/mob/parrot/idle6.ogg",26883915,5950],["assets/minecraft/sounds/mob/parrot/step1.ogg",26889924,3806],["assets/minecraft/sounds/mob/parrot/step2.ogg",26893789,3916],["assets/minecraft/sounds/mob/parrot/step3.ogg",26897764,4044],["assets/minecraft/sounds/mob/parrot/step4.ogg",26901867,4071],["assets/minecraft/sounds/mob/parrot/step5.ogg",26905997,4120],["assets/minecraft/sounds/mob/phantom/bite1.ogg",26910177,23374],["assets/minecraft/sounds/mob/phantom/bite2.ogg",26933611,36078],["assets/minecraft/sounds/mob/phantom/death1.ogg",26969750,48893],["assets/minecraft/sounds/mob/phantom/death2.ogg",27018704,34900],["assets/minecraft/sounds/mob/phantom/death3.ogg",27053665,35245],["assets/minecraft/sounds/mob/phantom/flap1.ogg",27088970,23438],["assets/minecraft/sounds/mob/phantom/flap2.ogg",27112468,27247],["assets/minecraft/sounds/mob/phantom/flap3.ogg",27139775,23964],["assets/minecraft/sounds/mob/phantom/flap4.ogg",27163799,21587],["assets/minecraft/sounds/mob/phantom/flap5.ogg",27185446,21876],["assets/minecraft/sounds/mob/phantom/flap6.ogg",27207382,22450],["assets/minecraft/sounds/mob/phantom/hurt1.ogg",27229892,14617],["assets/minecraft/sounds/mob/phantom/hurt2.ogg",27244569,16819],["assets/minecraft/sounds/mob/phantom/hurt3.ogg",27261448,16092],["assets/minecraft/sounds/mob/phantom/idle1.ogg",27277600,24899],["assets/minecraft/sounds/mob/phantom/idle2.ogg",27302559,25476],["assets/minecraft/sounds/mob/phantom/idle3.ogg",27328095,31338],["assets/minecraft/sounds/mob/phantom/idle4.ogg",27359493,29872],["assets/minecraft/sounds/mob/phantom/idle5.ogg",27389425,38527],["assets/minecraft/sounds/mob/phantom/swoop1.ogg",27428013,74453],["assets/minecraft/sounds/mob/phantom/swoop2.ogg",27502527,85150],["assets/minecraft/sounds/mob/phantom/swoop3.ogg",27587738,86100],["assets/minecraft/sounds/mob/phantom/swoop4.ogg",27673899,85802],["assets/minecraft/sounds/mob/pig/death.ogg",27759757,13694],["assets/minecraft/sounds/mob/pig/say1.ogg",27773506,5645],["assets/minecraft/sounds/mob/pig/say2.ogg",27779206,6798],["assets/minecraft/sounds/mob/pig/say3.ogg",27786059,5602],["assets/minecraft/sounds/mob/pig/step1.ogg",27791717,5285],["assets/minecraft/sounds/mob/pig/step2.ogg",27797058,4508],["assets/minecraft/sounds/mob/pig/step3.ogg",27801622,4722],["assets/minecraft/sounds/mob/pig/step4.ogg",27806400,4483],["assets/minecraft/sounds/mob/pig/step5.ogg",27810939,5493],["assets/minecraft/sounds/mob/pillager/celebrate1.ogg",27816498,39023],["assets/minecraft/sounds/mob/pillager/celebrate2.ogg",27855587,35075],["assets/minecraft/sounds/mob/pillager/celebrate3.ogg",27890728,40638],["assets/minecraft/sounds/mob/pillager/celebrate4.ogg",27931432,34503],["assets/minecraft/sounds/mob/pillager/death1.ogg",27965997,28882],["assets/minecraft/sounds/mob/pillager/death2.ogg",27994941,24070],["assets/minecraft/sounds/mob/pillager/horn_celebrate.ogg",28019081,52046],["assets/minecraft/sounds/mob/pillager/hurt1.ogg",28071188,23266],["assets/minecraft/sounds/mob/pillager/hurt2.ogg",28094515,23492],["assets/minecraft/sounds/mob/pillager/hurt3.ogg",28118068,22001],["assets/minecraft/sounds/mob/pillager/idle1.ogg",28140130,33096],["assets/minecraft/sounds/mob/pillager/idle2.ogg",28173287,21884],["assets/minecraft/sounds/mob/pillager/idle3.ogg",28195232,22642],["assets/minecraft/sounds/mob/pillager/idle4.ogg",28217935,32224],["assets/minecraft/sounds/mob/polarbear/death1.ogg",28250222,15304],["assets/minecraft/sounds/mob/polarbear/death2.ogg",28265589,13211],["assets/minecraft/sounds/mob/polarbear/death3.ogg",28278863,12329],["assets/minecraft/sounds/mob/polarbear/hurt1.ogg",28291254,8789],["assets/minecraft/sounds/mob/polarbear/hurt2.ogg",28300105,7596],["assets/minecraft/sounds/mob/polarbear/hurt3.ogg",28307763,10483],["assets/minecraft/sounds/mob/polarbear/hurt4.ogg",28318308,8936],["assets/minecraft/sounds/mob/polarbear/idle1.ogg",28327306,16030],["assets/minecraft/sounds/mob/polarbear/idle2.ogg",28343398,18689],["assets/minecraft/sounds/mob/polarbear/idle3.ogg",28362149,11289],["assets/minecraft/sounds/mob/polarbear/idle4.ogg",28373500,16419],["assets/minecraft/sounds/mob/polarbear/step1.ogg",28389981,7127],["assets/minecraft/sounds/mob/polarbear/step2.ogg",28397170,7428],["assets/minecraft/sounds/mob/polarbear/step3.ogg",28404660,6208],["assets/minecraft/sounds/mob/polarbear/step4.ogg",28410930,7358],["assets/minecraft/sounds/mob/polarbear/warning1.ogg",28418353,10122],["assets/minecraft/sounds/mob/polarbear/warning2.ogg",28428540,11975],["assets/minecraft/sounds/mob/polarbear/warning3.ogg",28440580,10677],["assets/minecraft/sounds/mob/polarbear_baby/idle1.ogg",28451324,16030],["assets/minecraft/sounds/mob/polarbear_baby/idle2.ogg",28467421,18689],["assets/minecraft/sounds/mob/polarbear_baby/idle3.ogg",28486177,17665],["assets/minecraft/sounds/mob/polarbear_baby/idle4.ogg",28503909,11289],["assets/minecraft/sounds/mob/rabbit/bunnymurder.ogg",28515263,7018],["assets/minecraft/sounds/mob/rabbit/hop1.ogg",28522339,5938],["assets/minecraft/sounds/mob/rabbit/hop2.ogg",28528335,6993],["assets/minecraft/sounds/mob/rabbit/hop3.ogg",28535386,6597],["assets/minecraft/sounds/mob/rabbit/hop4.ogg",28542041,5811],["assets/minecraft/sounds/mob/rabbit/hurt1.ogg",28547911,6750],["assets/minecraft/sounds/mob/rabbit/hurt2.ogg",28554720,5988],["assets/minecraft/sounds/mob/rabbit/hurt3.ogg",28560767,6389],["assets/minecraft/sounds/mob/rabbit/hurt4.ogg",28567215,6650],["assets/minecraft/sounds/mob/rabbit/idle1.ogg",28573924,5806],["assets/minecraft/sounds/mob/rabbit/idle2.ogg",28579789,6988],["assets/minecraft/sounds/mob/rabbit/idle3.ogg",28586836,5840],["assets/minecraft/sounds/mob/rabbit/idle4.ogg",28592735,8691],["assets/minecraft/sounds/mob/ravager/bite1.ogg",28601486,19907],["assets/minecraft/sounds/mob/ravager/bite2.ogg",28621453,28153],["assets/minecraft/sounds/mob/ravager/bite3.ogg",28649666,20921],["assets/minecraft/sounds/mob/ravager/celebrate1.ogg",28670652,35175],["assets/minecraft/sounds/mob/ravager/celebrate2.ogg",28705892,58978],["assets/minecraft/sounds/mob/ravager/death1.ogg",28764931,36851],["assets/minecraft/sounds/mob/ravager/death2.ogg",28801843,32132],["assets/minecraft/sounds/mob/ravager/death3.ogg",28834036,37365],["assets/minecraft/sounds/mob/ravager/hurt1.ogg",28871461,26398],["assets/minecraft/sounds/mob/ravager/hurt2.ogg",28897919,24356],["assets/minecraft/sounds/mob/ravager/hurt3.ogg",28922335,22610],["assets/minecraft/sounds/mob/ravager/hurt4.ogg",28945005,23172],["assets/minecraft/sounds/mob/ravager/idle1.ogg",28968237,32297],["assets/minecraft/sounds/mob/ravager/idle2.ogg",29000594,37237],["assets/minecraft/sounds/mob/ravager/idle3.ogg",29037891,30599],["assets/minecraft/sounds/mob/ravager/idle4.ogg",29068550,24809],["assets/minecraft/sounds/mob/ravager/idle5.ogg",29093419,32481],["assets/minecraft/sounds/mob/ravager/idle6.ogg",29125960,42940],["assets/minecraft/sounds/mob/ravager/idle7.ogg",29168960,40204],["assets/minecraft/sounds/mob/ravager/idle8.ogg",29209224,22332],["assets/minecraft/sounds/mob/ravager/roar1.ogg",29231616,43069],["assets/minecraft/sounds/mob/ravager/roar2.ogg",29274745,46932],["assets/minecraft/sounds/mob/ravager/roar3.ogg",29321737,44998],["assets/minecraft/sounds/mob/ravager/roar4.ogg",29366795,43159],["assets/minecraft/sounds/mob/ravager/step1.ogg",29410014,20571],["assets/minecraft/sounds/mob/ravager/step2.ogg",29430645,35934],["assets/minecraft/sounds/mob/ravager/step3.ogg",29466639,23796],["assets/minecraft/sounds/mob/ravager/step4.ogg",29490495,31456],["assets/minecraft/sounds/mob/ravager/step5.ogg",29522011,32316],["assets/minecraft/sounds/mob/ravager/stun1.ogg",29554387,36266],["assets/minecraft/sounds/mob/ravager/stun2.ogg",29590713,31532],["assets/minecraft/sounds/mob/ravager/stun3.ogg",29622305,30239],["assets/minecraft/sounds/mob/sheep/say1.ogg",29652601,9784],["assets/minecraft/sounds/mob/sheep/say2.ogg",29662442,8875],["assets/minecraft/sounds/mob/sheep/say3.ogg",29671374,9150],["assets/minecraft/sounds/mob/sheep/shear.ogg",29680582,6870],["assets/minecraft/sounds/mob/sheep/step1.ogg",29687510,4838],["assets/minecraft/sounds/mob/sheep/step2.ogg",29692406,4819],["assets/minecraft/sounds/mob/sheep/step3.ogg",29697283,4843],["assets/minecraft/sounds/mob/sheep/step4.ogg",29702184,5018],["assets/minecraft/sounds/mob/sheep/step5.ogg",29707260,5185],["assets/minecraft/sounds/mob/silverfish/hit1.ogg",29712507,7371],["assets/minecraft/sounds/mob/silverfish/hit2.ogg",29719940,6717],["assets/minecraft/sounds/mob/silverfish/hit3.ogg",29726719,7205],["assets/minecraft/sounds/mob/silverfish/kill.ogg",29733986,10410],["assets/minecraft/sounds/mob/silverfish/say1.ogg",29744458,6584],["assets/minecraft/sounds/mob/silverfish/say2.ogg",29751104,9782],["assets/minecraft/sounds/mob/silverfish/say3.ogg",29760948,7060],["assets/minecraft/sounds/mob/silverfish/say4.ogg",29768070,6394],["assets/minecraft/sounds/mob/silverfish/step1.ogg",29774527,8382],["assets/minecraft/sounds/mob/silverfish/step2.ogg",29782972,9498],["assets/minecraft/sounds/mob/silverfish/step3.ogg",29792533,9308],["assets/minecraft/sounds/mob/silverfish/step4.ogg",29801904,8842],["assets/minecraft/sounds/mob/skeleton/death.ogg",29810807,17073],["assets/minecraft/sounds/mob/skeleton/hurt1.ogg",29827941,9986],["assets/minecraft/sounds/mob/skeleton/hurt2.ogg",29837988,7798],["assets/minecraft/sounds/mob/skeleton/hurt3.ogg",29845847,8572],["assets/minecraft/sounds/mob/skeleton/hurt4.ogg",29854480,7848],["assets/minecraft/sounds/mob/skeleton/say1.ogg",29862388,8727],["assets/minecraft/sounds/mob/skeleton/say2.ogg",29871175,8485],["assets/minecraft/sounds/mob/skeleton/say3.ogg",29879720,8161],["assets/minecraft/sounds/mob/skeleton/step1.ogg",29887942,8444],["assets/minecraft/sounds/mob/skeleton/step2.ogg",29896447,8333],["assets/minecraft/sounds/mob/skeleton/step3.ogg",29904841,8565],["assets/minecraft/sounds/mob/skeleton/step4.ogg",29913467,8508],["assets/minecraft/sounds/mob/slime/attack1.ogg",29922035,7806],["assets/minecraft/sounds/mob/slime/attack2.ogg",29929901,7391],["assets/minecraft/sounds/mob/slime/big1.ogg",29937349,10917],["assets/minecraft/sounds/mob/slime/big2.ogg",29948323,7931],["assets/minecraft/sounds/mob/slime/big3.ogg",29956311,9436],["assets/minecraft/sounds/mob/slime/big4.ogg",29965804,9871],["assets/minecraft/sounds/mob/slime/small1.ogg",29975734,6269],["assets/minecraft/sounds/mob/slime/small2.ogg",29982062,5518],["assets/minecraft/sounds/mob/slime/small3.ogg",29987639,5314],["assets/minecraft/sounds/mob/slime/small4.ogg",29993012,5387],["assets/minecraft/sounds/mob/slime/small5.ogg",29998458,4826],["assets/minecraft/sounds/mob/spider/death.ogg",30003343,14380],["assets/minecraft/sounds/mob/spider/say1.ogg",30017781,9045],["assets/minecraft/sounds/mob/spider/say2.ogg",30026884,7405],["assets/minecraft/sounds/mob/spider/say3.ogg",30034347,7709],["assets/minecraft/sounds/mob/spider/say4.ogg",30042114,6343],["assets/minecraft/sounds/mob/spider/step1.ogg",30048516,8826],["assets/minecraft/sounds/mob/spider/step2.ogg",30057401,9695],["assets/minecraft/sounds/mob/spider/step3.ogg",30067155,9237],["assets/minecraft/sounds/mob/spider/step4.ogg",30076451,9326],["assets/minecraft/sounds/mob/stray/death1.ogg",30085836,18015],["assets/minecraft/sounds/mob/stray/death2.ogg",30103910,18817],["assets/minecraft/sounds/mob/stray/hurt1.ogg",30122785,8397],["assets/minecraft/sounds/mob/stray/hurt2.ogg",30131240,8126],["assets/minecraft/sounds/mob/stray/hurt3.ogg",30139424,8995],["assets/minecraft/sounds/mob/stray/hurt4.ogg",30148477,8585],["assets/minecraft/sounds/mob/stray/idle1.ogg",30157120,7372],["assets/minecraft/sounds/mob/stray/idle2.ogg",30164550,7470],["assets/minecraft/sounds/mob/stray/idle3.ogg",30172078,7531],["assets/minecraft/sounds/mob/stray/idle4.ogg",30179667,8977],["assets/minecraft/sounds/mob/stray/step1.ogg",30188702,7370],["assets/minecraft/sounds/mob/stray/step2.ogg",30196130,6635],["assets/minecraft/sounds/mob/stray/step3.ogg",30202823,7133],["assets/minecraft/sounds/mob/stray/step4.ogg",30210014,8524],["assets/minecraft/sounds/mob/turtle/armor.ogg",30218597,16097],["assets/minecraft/sounds/mob/turtle/baby/death1.ogg",30234759,34252],["assets/minecraft/sounds/mob/turtle/baby/death2.ogg",30269076,40657],["assets/minecraft/sounds/mob/turtle/baby/egg_hatched1.ogg",30309804,40705],["assets/minecraft/sounds/mob/turtle/baby/egg_hatched2.ogg",30350580,34496],["assets/minecraft/sounds/mob/turtle/baby/egg_hatched3.ogg",30385147,41099],["assets/minecraft/sounds/mob/turtle/baby/hurt1.ogg",30426310,20280],["assets/minecraft/sounds/mob/turtle/baby/hurt2.ogg",30446654,20526],["assets/minecraft/sounds/mob/turtle/baby/shamble1.ogg",30467247,11064],["assets/minecraft/sounds/mob/turtle/baby/shamble2.ogg",30478378,14217],["assets/minecraft/sounds/mob/turtle/baby/shamble3.ogg",30492662,11039],["assets/minecraft/sounds/mob/turtle/baby/shamble4.ogg",30503768,14206],["assets/minecraft/sounds/mob/turtle/death1.ogg",30518034,41904],["assets/minecraft/sounds/mob/turtle/death2.ogg",30559998,46779],["assets/minecraft/sounds/mob/turtle/death3.ogg",30606837,46448],["assets/minecraft/sounds/mob/turtle/egg/drop_egg1.ogg",30653352,21626],["assets/minecraft/sounds/mob/turtle/egg/drop_egg2.ogg",30675045,23135],["assets/minecraft/sounds/mob/turtle/egg/egg_break1.ogg",30698248,40508],["assets/minecraft/sounds/mob/turtle/egg/egg_break2.ogg",30738824,34382],["assets/minecraft/sounds/mob/turtle/egg/egg_crack1.ogg",30773274,18227],["assets/minecraft/sounds/mob/turtle/egg/egg_crack2.ogg",30791569,23042],["assets/minecraft/sounds/mob/turtle/egg/egg_crack3.ogg",30814679,22142],["assets/minecraft/sounds/mob/turtle/egg/egg_crack4.ogg",30836889,16180],["assets/minecraft/sounds/mob/turtle/egg/egg_crack5.ogg",30853137,22462],["assets/minecraft/sounds/mob/turtle/egg/jump_egg1.ogg",30875666,12528],["assets/minecraft/sounds/mob/turtle/egg/jump_egg2.ogg",30888261,15619],["assets/minecraft/sounds/mob/turtle/egg/jump_egg3.ogg",30903947,14623],["assets/minecraft/sounds/mob/turtle/egg/jump_egg4.ogg",30918637,18705],["assets/minecraft/sounds/mob/turtle/hurt1.ogg",30937401,20170],["assets/minecraft/sounds/mob/turtle/hurt2.ogg",30957630,18385],["assets/minecraft/sounds/mob/turtle/hurt3.ogg",30976074,22635],["assets/minecraft/sounds/mob/turtle/hurt4.ogg",30998768,16727],["assets/minecraft/sounds/mob/turtle/hurt5.ogg",31015554,18333],["assets/minecraft/sounds/mob/turtle/idle1.ogg",31033946,16977],["assets/minecraft/sounds/mob/turtle/idle2.ogg",31050982,20687],["assets/minecraft/sounds/mob/turtle/idle3.ogg",31071728,22078],["assets/minecraft/sounds/mob/turtle/swim/swim1.ogg",31093870,29316],["assets/minecraft/sounds/mob/turtle/swim/swim2.ogg",31123250,31561],["assets/minecraft/sounds/mob/turtle/swim/swim3.ogg",31154875,34277],["assets/minecraft/sounds/mob/turtle/swim/swim4.ogg",31189216,31553],["assets/minecraft/sounds/mob/turtle/swim/swim5.ogg",31220833,23774],["assets/minecraft/sounds/mob/turtle/walk1.ogg",31244666,19619],["assets/minecraft/sounds/mob/turtle/walk2.ogg",31264344,18554],["assets/minecraft/sounds/mob/turtle/walk3.ogg",31282957,17903],["assets/minecraft/sounds/mob/turtle/walk4.ogg",31300919,19344],["assets/minecraft/sounds/mob/turtle/walk5.ogg",31320322,17815],["assets/minecraft/sounds/mob/vex/charge1.ogg",31338195,20167],["assets/minecraft/sounds/mob/vex/charge2.ogg",31358420,20344],["assets/minecraft/sounds/mob/vex/charge3.ogg",31378822,23488],["assets/minecraft/sounds/mob/vex/death1.ogg",31402367,15245],["assets/minecraft/sounds/mob/vex/death2.ogg",31417669,15298],["assets/minecraft/sounds/mob/vex/hurt1.ogg",31433023,15388],["assets/minecraft/sounds/mob/vex/hurt2.ogg",31448467,15839],["assets/minecraft/sounds/mob/vex/idle1.ogg",31464362,16578],["assets/minecraft/sounds/mob/vex/idle2.ogg",31480996,22480],["assets/minecraft/sounds/mob/vex/idle3.ogg",31503532,24561],["assets/minecraft/sounds/mob/vex/idle4.ogg",31528149,26684],["assets/minecraft/sounds/mob/villager/death.ogg",31554894,8428],["assets/minecraft/sounds/mob/villager/haggle1.ogg",31563385,7104],["assets/minecraft/sounds/mob/villager/haggle2.ogg",31570552,6911],["assets/minecraft/sounds/mob/villager/haggle3.ogg",31577526,6891],["assets/minecraft/sounds/mob/villager/hit1.ogg",31584477,5843],["assets/minecraft/sounds/mob/villager/hit2.ogg",31590380,5455],["assets/minecraft/sounds/mob/villager/hit3.ogg",31595895,5424],["assets/minecraft/sounds/mob/villager/hit4.ogg",31601379,5160],["assets/minecraft/sounds/mob/villager/idle1.ogg",31606600,8605],["assets/minecraft/sounds/mob/villager/idle2.ogg",31615266,10948],["assets/minecraft/sounds/mob/villager/idle3.ogg",31626275,7106],["assets/minecraft/sounds/mob/villager/no1.ogg",31633440,7715],["assets/minecraft/sounds/mob/villager/no2.ogg",31641214,7051],["assets/minecraft/sounds/mob/villager/no3.ogg",31648324,8697],["assets/minecraft/sounds/mob/villager/yes1.ogg",31657081,9191],["assets/minecraft/sounds/mob/villager/yes2.ogg",31666332,11025],["assets/minecraft/sounds/mob/villager/yes3.ogg",31677417,6712],["assets/minecraft/sounds/mob/vindication_illager/celebrate1.ogg",31684206,27448],["assets/minecraft/sounds/mob/vindication_illager/celebrate2.ogg",31711731,26319],["assets/minecraft/sounds/mob/vindication_illager/death1.ogg",31738123,7464],["assets/minecraft/sounds/mob/vindication_illager/death2.ogg",31745660,7343],["assets/minecraft/sounds/mob/vindication_illager/hurt1.ogg",31753075,6290],["assets/minecraft/sounds/mob/vindication_illager/hurt2.ogg",31759437,6573],["assets/minecraft/sounds/mob/vindication_illager/hurt3.ogg",31766082,6764],["assets/minecraft/sounds/mob/vindication_illager/idle1.ogg",31772918,8206],["assets/minecraft/sounds/mob/vindication_illager/idle2.ogg",31781196,6707],["assets/minecraft/sounds/mob/vindication_illager/idle3.ogg",31787975,6572],["assets/minecraft/sounds/mob/vindication_illager/idle4.ogg",31794619,8166],["assets/minecraft/sounds/mob/vindication_illager/idle5.ogg",31802857,7219],["assets/minecraft/sounds/mob/wandering_trader/appeared1.ogg",31810149,26806],["assets/minecraft/sounds/mob/wandering_trader/appeared2.ogg",31837028,36095],["assets/minecraft/sounds/mob/wandering_trader/death.ogg",31873192,20779],["assets/minecraft/sounds/mob/wandering_trader/disappeared1.ogg",31894047,22762],["assets/minecraft/sounds/mob/wandering_trader/disappeared2.ogg",31916885,28999],["assets/minecraft/sounds/mob/wandering_trader/drink_milk1.ogg",31945959,20906],["assets/minecraft/sounds/mob/wandering_trader/drink_milk2.ogg",31966940,20845],["assets/minecraft/sounds/mob/wandering_trader/drink_milk3.ogg",31987860,25723],["assets/minecraft/sounds/mob/wandering_trader/drink_milk4.ogg",32013658,28875],["assets/minecraft/sounds/mob/wandering_trader/drink_milk5.ogg",32042608,21952],["assets/minecraft/sounds/mob/wandering_trader/drink_potion.ogg",32064636,13742],["assets/minecraft/sounds/mob/wandering_trader/haggle1.ogg",32078449,29245],["assets/minecraft/sounds/mob/wandering_trader/haggle2.ogg",32107765,29577],["assets/minecraft/sounds/mob/wandering_trader/haggle3.ogg",32137413,11908],["assets/minecraft/sounds/mob/wandering_trader/hurt1.ogg",32149390,13985],["assets/minecraft/sounds/mob/wandering_trader/hurt2.ogg",32163444,11984],["assets/minecraft/sounds/mob/wandering_trader/hurt3.ogg",32175497,11670],["assets/minecraft/sounds/mob/wandering_trader/hurt4.ogg",32187236,13629],["assets/minecraft/sounds/mob/wandering_trader/idle1.ogg",32200934,14936],["assets/minecraft/sounds/mob/wandering_trader/idle2.ogg",32215939,19854],["assets/minecraft/sounds/mob/wandering_trader/idle3.ogg",32235862,30358],["assets/minecraft/sounds/mob/wandering_trader/idle4.ogg",32266289,23366],["assets/minecraft/sounds/mob/wandering_trader/idle5.ogg",32289724,15501],["assets/minecraft/sounds/mob/wandering_trader/no1.ogg",32305292,20436],["assets/minecraft/sounds/mob/wandering_trader/no2.ogg",32325795,25278],["assets/minecraft/sounds/mob/wandering_trader/no3.ogg",32351140,30394],["assets/minecraft/sounds/mob/wandering_trader/no4.ogg",32381601,18414],["assets/minecraft/sounds/mob/wandering_trader/no5.ogg",32400082,22823],["assets/minecraft/sounds/mob/wandering_trader/reappeared1.ogg",32422980,35041],["assets/minecraft/sounds/mob/wandering_trader/reappeared2.ogg",32458096,26562],["assets/minecraft/sounds/mob/wandering_trader/yes1.ogg",32484726,21230],["assets/minecraft/sounds/mob/wandering_trader/yes2.ogg",32506024,21564],["assets/minecraft/sounds/mob/wandering_trader/yes3.ogg",32527656,22377],["assets/minecraft/sounds/mob/wandering_trader/yes4.ogg",32550101,30561],["assets/minecraft/sounds/mob/wither/death.ogg",32580721,62674],["assets/minecraft/sounds/mob/wither/hurt1.ogg",32643454,16650],["assets/minecraft/sounds/mob/wither/hurt2.ogg",32660163,16744],["assets/minecraft/sounds/mob/wither/hurt3.ogg",32676966,16731],["assets/minecraft/sounds/mob/wither/hurt4.ogg",32693756,16699],["assets/minecraft/sounds/mob/wither/idle1.ogg",32710514,19699],["assets/minecraft/sounds/mob/wither/idle2.ogg",32730272,19332],["assets/minecraft/sounds/mob/wither/idle3.ogg",32749663,19307],["assets/minecraft/sounds/mob/wither/idle4.ogg",32769029,19355],["assets/minecraft/sounds/mob/wither/shoot.ogg",32788443,11481],["assets/minecraft/sounds/mob/wither/spawn.ogg",32799983,151896],["assets/minecraft/sounds/mob/wither_skeleton/death1.ogg",32951948,15618],["assets/minecraft/sounds/mob/wither_skeleton/death2.ogg",32967635,16220],["assets/minecraft/sounds/mob/wither_skeleton/hurt1.ogg",32983923,13847],["assets/minecraft/sounds/mob/wither_skeleton/hurt2.ogg",32997838,12306],["assets/minecraft/sounds/mob/wither_skeleton/hurt3.ogg",33010212,11285],["assets/minecraft/sounds/mob/wither_skeleton/hurt4.ogg",33021565,12448],["assets/minecraft/sounds/mob/wither_skeleton/idle1.ogg",33034081,28586],["assets/minecraft/sounds/mob/wither_skeleton/idle2.ogg",33062735,30936],["assets/minecraft/sounds/mob/wither_skeleton/idle3.ogg",33093739,25853],["assets/minecraft/sounds/mob/wither_skeleton/step1.ogg",33119660,8994],["assets/minecraft/sounds/mob/wither_skeleton/step2.ogg",33128722,8304],["assets/minecraft/sounds/mob/wither_skeleton/step3.ogg",33137094,8738],["assets/minecraft/sounds/mob/wither_skeleton/step4.ogg",33145900,9032],["assets/minecraft/sounds/mob/wolf/bark1.ogg",33154989,5398],["assets/minecraft/sounds/mob/wolf/bark2.ogg",33160444,5447],["assets/minecraft/sounds/mob/wolf/bark3.ogg",33165948,5645],["assets/minecraft/sounds/mob/wolf/death.ogg",33171650,7474],["assets/minecraft/sounds/mob/wolf/growl1.ogg",33179182,12761],["assets/minecraft/sounds/mob/wolf/growl2.ogg",33192001,10311],["assets/minecraft/sounds/mob/wolf/growl3.ogg",33202370,13663],["assets/minecraft/sounds/mob/wolf/howl1.ogg",33216090,16994],["assets/minecraft/sounds/mob/wolf/howl2.ogg",33233141,18136],["assets/minecraft/sounds/mob/wolf/hurt1.ogg",33251334,6164],["assets/minecraft/sounds/mob/wolf/hurt2.ogg",33257555,6082],["assets/minecraft/sounds/mob/wolf/hurt3.ogg",33263694,6381],["assets/minecraft/sounds/mob/wolf/panting.ogg",33270134,7380],["assets/minecraft/sounds/mob/wolf/shake.ogg",33277571,13502],["assets/minecraft/sounds/mob/wolf/step1.ogg",33291130,4777],["assets/minecraft/sounds/mob/wolf/step2.ogg",33295964,4766],["assets/minecraft/sounds/mob/wolf/step3.ogg",33300787,4745],["assets/minecraft/sounds/mob/wolf/step4.ogg",33305589,4869],["assets/minecraft/sounds/mob/wolf/step5.ogg",33310515,5143],["assets/minecraft/sounds/mob/wolf/whine.ogg",33315715,7846],["assets/minecraft/sounds/mob/zombie/death.ogg",33323620,9836],["assets/minecraft/sounds/mob/zombie/hurt1.ogg",33333515,11047],["assets/minecraft/sounds/mob/zombie/hurt2.ogg",33344621,11005],["assets/minecraft/sounds/mob/zombie/infect.ogg",33355686,20085],["assets/minecraft/sounds/mob/zombie/metal1.ogg",33375831,8632],["assets/minecraft/sounds/mob/zombie/metal2.ogg",33384523,8889],["assets/minecraft/sounds/mob/zombie/metal3.ogg",33393472,8843],["assets/minecraft/sounds/mob/zombie/remedy.ogg",33402375,38114],["assets/minecraft/sounds/mob/zombie/say1.ogg",33440547,16877],["assets/minecraft/sounds/mob/zombie/say2.ogg",33457482,15423],["assets/minecraft/sounds/mob/zombie/say3.ogg",33472963,19806],["assets/minecraft/sounds/mob/zombie/step1.ogg",33492828,13871],["assets/minecraft/sounds/mob/zombie/step2.ogg",33506758,12214],["assets/minecraft/sounds/mob/zombie/step3.ogg",33519031,11734],["assets/minecraft/sounds/mob/zombie/step4.ogg",33530824,9822],["assets/minecraft/sounds/mob/zombie/step5.ogg",33540705,14377],["assets/minecraft/sounds/mob/zombie/unfect.ogg",33555142,19917],["assets/minecraft/sounds/mob/zombie/wood1.ogg",33575118,7761],["assets/minecraft/sounds/mob/zombie/wood2.ogg",33582938,7649],["assets/minecraft/sounds/mob/zombie/wood3.ogg",33590646,8090],["assets/minecraft/sounds/mob/zombie/wood4.ogg",33598795,7608],["assets/minecraft/sounds/mob/zombie/woodbreak.ogg",33606466,10929],["assets/minecraft/sounds/mob/zombie_villager/death.ogg",33617463,10274],["assets/minecraft/sounds/mob/zombie_villager/hurt1.ogg",33627805,11898],["assets/minecraft/sounds/mob/zombie_villager/hurt2.ogg",33639771,11968],["assets/minecraft/sounds/mob/zombie_villager/say1.ogg",33651806,13397],["assets/minecraft/sounds/mob/zombie_villager/say2.ogg",33665270,13458],["assets/minecraft/sounds/mob/zombie_villager/say3.ogg",33678795,18807],["assets/minecraft/sounds/mob/zombiepig/zpig1.ogg",33697664,8536],["assets/minecraft/sounds/mob/zombiepig/zpig2.ogg",33706262,10038],["assets/minecraft/sounds/mob/zombiepig/zpig3.ogg",33716362,5916],["assets/minecraft/sounds/mob/zombiepig/zpig4.ogg",33722340,7066],["assets/minecraft/sounds/mob/zombiepig/zpigangry1.ogg",33729473,8946],["assets/minecraft/sounds/mob/zombiepig/zpigangry2.ogg",33738486,5789],["assets/minecraft/sounds/mob/zombiepig/zpigangry3.ogg",33744342,9061],["assets/minecraft/sounds/mob/zombiepig/zpigangry4.ogg",33753470,9925],["assets/minecraft/sounds/mob/zombiepig/zpigdeath.ogg",33763461,10357],["assets/minecraft/sounds/mob/zombiepig/zpighurt1.ogg",33773884,6935],["assets/minecraft/sounds/mob/zombiepig/zpighurt2.ogg",33780885,6245],["assets/minecraft/sounds/note/banjo.ogg",33787183,13285],["assets/minecraft/sounds/note/bass.ogg",33800520,5479],["assets/minecraft/sounds/note/bassattack.ogg",33806057,5574],["assets/minecraft/sounds/note/bd.ogg",33811681,3850],["assets/minecraft/sounds/note/bell.ogg",33815583,5907],["assets/minecraft/sounds/note/bit.ogg",33821541,12618],["assets/minecraft/sounds/note/cow_bell.ogg",33834215,8428],["assets/minecraft/sounds/note/didgeridoo.ogg",33842701,12012],["assets/minecraft/sounds/note/flute.ogg",33854766,8137],["assets/minecraft/sounds/note/guitar.ogg",33862957,7989],["assets/minecraft/sounds/note/harp.ogg",33870998,6137],["assets/minecraft/sounds/note/harp2.ogg",33877188,7533],["assets/minecraft/sounds/note/hat.ogg",33884772,3880],["assets/minecraft/sounds/note/icechime.ogg",33888708,11139],["assets/minecraft/sounds/note/iron_xylophone.ogg",33899909,9559],["assets/minecraft/sounds/note/pling.ogg",33909521,6274],["assets/minecraft/sounds/note/snare.ogg",33915848,3969],["assets/minecraft/sounds/note/xylobone.ogg",33919873,4689],["assets/minecraft/sounds/portal/portal.ogg",33924618,25153],["assets/minecraft/sounds/portal/travel.ogg",33949827,54283],["assets/minecraft/sounds/portal/trigger.ogg",34004167,24992],["assets/minecraft/sounds/random/anvil_break.ogg",34029220,13741],["assets/minecraft/sounds/random/anvil_land.ogg",34043021,9210],["assets/minecraft/sounds/random/anvil_use.ogg",34052290,13633],["assets/minecraft/sounds/random/bow.ogg",34065976,6658],["assets/minecraft/sounds/random/bowhit1.ogg",34072691,11106],["assets/minecraft/sounds/random/bowhit2.ogg",34083854,10640],["assets/minecraft/sounds/random/bowhit3.ogg",34094551,13252],["assets/minecraft/sounds/random/bowhit4.ogg",34107860,15430],["assets/minecraft/sounds/random/break.ogg",34123345,6551],["assets/minecraft/sounds/random/breath.ogg",34129952,14331],["assets/minecraft/sounds/random/burp.ogg",34144337,6337],["assets/minecraft/sounds/random/chestclosed.ogg",34150735,7779],["assets/minecraft/sounds/random/chestopen.ogg",34158573,8703],["assets/minecraft/sounds/random/classic_hurt.ogg",34167338,11499],["assets/minecraft/sounds/random/click.ogg",34178892,9138],["assets/minecraft/sounds/random/click_stereo.ogg",34188092,7046],["assets/minecraft/sounds/random/door_close.ogg",34195198,6510],["assets/minecraft/sounds/random/door_open.ogg",34201767,7536],["assets/minecraft/sounds/random/drink.ogg",34209358,7734],["assets/minecraft/sounds/random/eat1.ogg",34217146,5678],["assets/minecraft/sounds/random/eat2.ogg",34222878,5677],["assets/minecraft/sounds/random/eat3.ogg",34228609,5813],["assets/minecraft/sounds/random/explode1.ogg",34234480,19732],["assets/minecraft/sounds/random/explode2.ogg",34254270,25246],["assets/minecraft/sounds/random/explode3.ogg",34279574,25298],["assets/minecraft/sounds/random/explode4.ogg",34304930,25090],["assets/minecraft/sounds/random/fizz.ogg",34330074,17002],["assets/minecraft/sounds/random/fuse.ogg",34347130,29271],["assets/minecraft/sounds/random/glass1.ogg",34376457,7443],["assets/minecraft/sounds/random/glass2.ogg",34383956,7532],["assets/minecraft/sounds/random/glass3.ogg",34391544,7592],["assets/minecraft/sounds/random/levelup.ogg",34399193,15799],["assets/minecraft/sounds/random/orb.ogg",34415045,7139],["assets/minecraft/sounds/random/pop.ogg",34422237,4193],["assets/minecraft/sounds/random/splash.ogg",34426486,11333],["assets/minecraft/sounds/random/successful_hit.ogg",34437883,7139],["assets/minecraft/sounds/random/wood_click.ogg",34445082,4385],["assets/minecraft/sounds/step/cloth1.ogg",34449521,4832],["assets/minecraft/sounds/step/cloth2.ogg",34454407,4862],["assets/minecraft/sounds/step/cloth3.ogg",34459323,4897],["assets/minecraft/sounds/step/cloth4.ogg",34464274,4844],["assets/minecraft/sounds/step/coral1.ogg",34469172,17020],["assets/minecraft/sounds/step/coral2.ogg",34486246,14791],["assets/minecraft/sounds/step/coral3.ogg",34501091,17802],["assets/minecraft/sounds/step/coral4.ogg",34518947,16582],["assets/minecraft/sounds/step/coral5.ogg",34535583,16905],["assets/minecraft/sounds/step/coral6.ogg",34552542,18439],["assets/minecraft/sounds/step/grass1.ogg",34571035,7126],["assets/minecraft/sounds/step/grass2.ogg",34578215,8131],["assets/minecraft/sounds/step/grass3.ogg",34586400,7013],["assets/minecraft/sounds/step/grass4.ogg",34593467,7377],["assets/minecraft/sounds/step/grass5.ogg",34600898,7801],["assets/minecraft/sounds/step/grass6.ogg",34608753,7709],["assets/minecraft/sounds/step/gravel1.ogg",34616517,7757],["assets/minecraft/sounds/step/gravel2.ogg",34624329,7921],["assets/minecraft/sounds/step/gravel3.ogg",34632305,7488],["assets/minecraft/sounds/step/gravel4.ogg",34639848,8075],["assets/minecraft/sounds/step/ladder1.ogg",34647978,6021],["assets/minecraft/sounds/step/ladder2.ogg",34654054,6125],["assets/minecraft/sounds/step/ladder3.ogg",34660234,6281],["assets/minecraft/sounds/step/ladder4.ogg",34666570,6182],["assets/minecraft/sounds/step/ladder5.ogg",34672807,6077],["assets/minecraft/sounds/step/sand1.ogg",34678937,5123],["assets/minecraft/sounds/step/sand2.ogg",34684113,5114],["assets/minecraft/sounds/step/sand3.ogg",34689280,5144],["assets/minecraft/sounds/step/sand4.ogg",34694477,5321],["assets/minecraft/sounds/step/sand5.ogg",34699851,5182],["assets/minecraft/sounds/step/scaffold1.ogg",34705090,15004],["assets/minecraft/sounds/step/scaffold2.ogg",34720151,12789],["assets/minecraft/sounds/step/scaffold3.ogg",34732997,14578],["assets/minecraft/sounds/step/scaffold4.ogg",34747632,12740],["assets/minecraft/sounds/step/scaffold5.ogg",34760429,15157],["assets/minecraft/sounds/step/scaffold6.ogg",34775643,12097],["assets/minecraft/sounds/step/scaffold7.ogg",34787797,15382],["assets/minecraft/sounds/step/snow1.ogg",34803232,6532],["assets/minecraft/sounds/step/snow2.ogg",34809817,6567],["assets/minecraft/sounds/step/snow3.ogg",34816437,6540],["assets/minecraft/sounds/step/snow4.ogg",34823030,6501],["assets/minecraft/sounds/step/stone1.ogg",34829585,8012],["assets/minecraft/sounds/step/stone2.ogg",34837651,7086],["assets/minecraft/sounds/step/stone3.ogg",34844791,6631],["assets/minecraft/sounds/step/stone4.ogg",34851476,7520],["assets/minecraft/sounds/step/stone5.ogg",34859050,7752],["assets/minecraft/sounds/step/stone6.ogg",34866856,8178],["assets/minecraft/sounds/step/wet_grass1.ogg",34875092,14685],["assets/minecraft/sounds/step/wet_grass2.ogg",34889835,15897],["assets/minecraft/sounds/step/wet_grass3.ogg",34905790,15121],["assets/minecraft/sounds/step/wet_grass4.ogg",34920969,13456],["assets/minecraft/sounds/step/wet_grass5.ogg",34934483,16871],["assets/minecraft/sounds/step/wet_grass6.ogg",34951412,15414],["assets/minecraft/sounds/step/wood1.ogg",34966879,17045],["assets/minecraft/sounds/step/wood2.ogg",34983977,18859],["assets/minecraft/sounds/step/wood3.ogg",35002889,18392],["assets/minecraft/sounds/step/wood4.ogg",35021334,19219],["assets/minecraft/sounds/step/wood5.ogg",35040606,23537],["assets/minecraft/sounds/step/wood6.ogg",35064196,19911],["assets/minecraft/sounds/tile/piston/in.ogg",35084164,5900],["assets/minecraft/sounds/tile/piston/out.ogg",35090122,6059],["assets/minecraft/sounds/ui/cartography_table/drawmap1.ogg",35096253,6699],["assets/minecraft/sounds/ui/cartography_table/drawmap2.ogg",35103024,6205],["assets/minecraft/sounds/ui/cartography_table/drawmap3.ogg",35109301,6556],["assets/minecraft/sounds/ui/loom/select_pattern1.ogg",35115923,22942],["assets/minecraft/sounds/ui/loom/select_pattern2.ogg",35138931,20436],["assets/minecraft/sounds/ui/loom/select_pattern3.ogg",35159433,22195],["assets/minecraft/sounds/ui/loom/select_pattern4.ogg",35181694,21082],["assets/minecraft/sounds/ui/loom/select_pattern5.ogg",35202842,26038],["assets/minecraft/sounds/ui/loom/take_result1.ogg",35228943,18659],["assets/minecraft/sounds/ui/loom/take_result2.ogg",35247665,21497],["assets/minecraft/sounds/ui/stonecutter/cut1.ogg",35269224,6235],["assets/minecraft/sounds/ui/stonecutter/cut2.ogg",35275521,6247],["assets/minecraft/sounds/ui/toast/challenge_complete.ogg",35281838,91536],["assets/minecraft/sounds/ui/toast/in.ogg",35373428,20040],["assets/minecraft/sounds/ui/toast/out.ogg",35393523,19939]],"sha1":"0709ea840f246f8ef25e442c1256dc23903e1ccb"},"music.epk":{"size":131422833,"entries":[["assets/minecraft/sounds/music/game/calm1.ogg",129,2530812],["assets/minecraft/sounds/music/game/calm2.ogg",2531000,1976731],["assets/minecraft/sounds/music/game/calm3.ogg",4507790,2232651],["assets/minecraft/sounds/music/game/creative/creative1.ogg",6740513,4271435],["assets/minecraft/sounds/music/game/creative/creative2.ogg",11012020,3704574],["assets/minecraft/sounds/music/game/creative/creative3.ogg",14716666,3834148],["assets/minecraft/sounds/music/game/creative/creative4.ogg",18550886,3668042],["assets/minecraft/sounds/music/game/creative/creative5.ogg",22219000,5532231],["assets/minecraft/sounds/music/game/creative/creative6.ogg",27751303,5468843],["assets/minecraft/sounds/music/game/end/boss.ogg",33220208,3329788],["assets/minecraft/sounds/music/game/end/credits.ogg",36550061,6065908],["assets/minecraft/sounds/music/game/end/end.ogg",42616030,9914930],["assets/minecraft/sounds/music/game/hal1.ogg",52531018,1972217],["assets/minecraft/sounds/music/game/hal2.ogg",54503293,1754429],["assets/minecraft/sounds/music/game/hal3.ogg",56257780,1923269],["assets/minecraft/sounds/music/game/hal4.ogg",58181107,2558252],["assets/minecraft/sounds/music/game/nether/nether1.ogg",60739427,2731933],["assets/minecraft/sounds/music/game/nether/nether2.ogg",63471428,2783300],["assets/minecraft/sounds/music/game/nether/nether3.ogg",66254796,2460079],["assets/minecraft/sounds/music/game/nether/nether4.ogg",68714943,2771287],["assets/minecraft/sounds/music/game/nuance1.ogg",71486291,156322],["assets/minecraft/sounds/music/game/nuance2.ogg",71642674,219029],["assets/minecraft/sounds/music/game/piano1.ogg",71861763,542805],["assets/minecraft/sounds/music/game/piano2.ogg",72404628,824333],["assets/minecraft/sounds/music/game/piano3.ogg",73229021,2665984],["assets/minecraft/sounds/music/game/water/axolotl.ogg",75895072,10423856],["assets/minecraft/sounds/music/game/water/dragon_fish.ogg",86318999,12241436],["assets/minecraft/sounds/music/game/water/shuniji.ogg",98560502,8697303],["assets/minecraft/sounds/music/menu/menu1.ogg",107257864,1744657],["assets/minecraft/sounds/music/menu/menu2.ogg",109002580,1809290],["assets/minecraft/sounds/music/menu/menu3.ogg",110811929,1724614],["assets/minecraft/sounds/music/menu/menu4.ogg",112536602,2017245],["assets/minecraft/sounds/records/11.ogg",114553900,591997],["assets/minecraft/sounds/records/13.ogg",115145950,1071028],["assets/minecraft/sounds/records/blocks.ogg",116217035,2587419],["assets/minecraft/sounds/records/cat.ogg",118804508,1286636],["assets/minecraft/sounds/records/chirp.ogg",120091200,1379756],["assets/minecraft/sounds/records/far.ogg",121471010,1285938],["assets/minecraft/sounds/records/mall.ogg",122757003,1430016],["assets/minecraft/sounds/records/mellohi.ogg",124187077,663709],["assets/minecraft/sounds/records/stal.ogg",124850841,1180789],["assets/minecraft/sounds/records/strad.ogg",126031686,1558180],["assets/minecraft/sounds/records/wait.ogg",127589921,1845255],["assets/minecraft/sounds/records/ward.ogg",129435231,1987588]],"sha1":"5a613e342c04dd0d520e4845fdd107893497b54e"}}};
/*
 * Eaglercraft 26.4 web — lazy EPK staging for audio packs.
 *
 * assets.epk is small (10 MB on disk / 22 MB of files) and is read synchronously by the
 * vanilla ResourceManager during resource reload, so it keeps the original in-memory Java
 * path. sounds.epk (90 MB) and music.epk (295 MB) are different: they are only consulted
 * when a sound/music track starts. Their EPK entry index is shipped as a small generated
 * script (epk-index.js, ~450 KB, injected by selectPack() below), so at boot we know
 * every path -> {pack, offset, len} without touching the pack bytes.
 *
 * Two packs: the original (default) and the opt-in lite Opus pack under lite/ (same
 * file names, its own lite/epk-index.js). ?audio=lite or ?audio=original chooses and
 * is remembered in localStorage; only the chosen pack is downloaded. The lite pack is
 * used only if the browser decodes Ogg Opus.
 *
 * The packs themselves are downloaded ONCE and streamed into browser storage (OPFS
 * preferred, IndexedDB in 1 MiB chunks otherwise) in the background. Without storage,
 * each entry is read with an HTTP Range request. Only the small path index lives
 * in memory. Files are served on demand:
 *
 *   read(path, cb)      -> ArrayBuffer of one entry (sound effects, decoded on first play)
 *   streamUrl(path, cb) -> blob: URL for one entry (music/records, played by an <audio>
 *                          element + MediaElementAudioSourceNode and never decoded into
 *                          an AudioBuffer)
 *
 * The staged copies are keyed by their sha1 from the index; without one by the page build id (sha256 over classes.wasm, this shell
 * and the EPK files), so a new build invalidates them. If a file is requested before its
 * pack finished staging, a bounded HTTP Range request fetches only that entry (servers
 * that ignore Range are detected and we wait for staging instead of pulling the whole
 * pack into memory).
 *
 * Audio bytes are stored byte-for-byte as shipped in the EPK (no re-encoding, no trimming).
 * The uncompressed EPK layout is random access (compression '0'): every FILE entry is
 *   type(4) nameLen(1) name len(4) crc(4) data(len-5) ':' '>'
 */
(function () {
	"use strict";

	var STORE_DIR = "eaglercraft_1_15_2_epk-v1";
	var DB_NAME = "eaglercraft_1_15_2_epk";
	var DB_STORE = "packs";

	function log(s) {
		try { (window.__log || []).push("L:[epk-store] " + s); } catch (e) {}
	}
	function warn(s) {
		try { (window.__log || []).push("W:[epk-store] " + s); } catch (e) {}
	}

	var CHUNK = 1048576;
	var PREF_KEY = "eaglercraft.audioPack";
	var variant = "original";
	function rawIndex() {
		return (window.__eaglerEpkIndex && window.__eaglerEpkIndex.packs) || null;
	}
	var index = Object.create(null);   // full EPK path -> { pack, offset, len }
	var packs = Object.create(null);   // pack name -> pack record
	var urls = Object.create(null);    // object URL -> true (revoke bookkeeping)
	var indexCount = 0;
	var configured = false;

	function basename(u) {
		try {
			var s = String(u || "").split("/").pop();
			return s.split("?")[0].split("#")[0];
		} catch (e) { return ""; }
	}

	function buildId() {
		return (typeof window.__eaglerBuildId === "string" && window.__eaglerBuildId)
			? window.__eaglerBuildId : "dev";
	}

	// ---- storage backends ---------------------------------------------------

	var opfsRootPromise = null;
	function opfsRoot() {
		if (opfsRootPromise) return opfsRootPromise;
		opfsRootPromise = (async function () {
			try {
				if (typeof navigator === "undefined" || !navigator.storage
						|| typeof navigator.storage.getDirectory !== "function") return null;
				var root = await navigator.storage.getDirectory();
				return await root.getDirectoryHandle(STORE_DIR, { create: true });
			} catch (e) {
				warn("OPFS unavailable: " + e);
				return null;
			}
		})();
		return opfsRootPromise;
	}

	var dbPromise = null;
	function idb() {
		if (dbPromise) return dbPromise;
		dbPromise = new Promise(function (resolve) {
			try {
				if (typeof indexedDB === "undefined") { resolve(null); return; }
				var req = indexedDB.open(DB_NAME, 1);
				req.onupgradeneeded = function () {
					var db = req.result;
					if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
				};
				req.onsuccess = function () { resolve(req.result); };
				req.onerror = function () { warn("IndexedDB unavailable: " + req.error); resolve(null); };
			} catch (e) { resolve(null); }
		});
		return dbPromise;
	}
	function idbGet(key) {
		return idb().then(function (db) {
			if (!db) return null;
			return new Promise(function (resolve) {
				try {
					var tx = db.transaction(DB_STORE, "readonly");
					var req = tx.objectStore(DB_STORE).get(key);
					req.onsuccess = function () { resolve(req.result || null); };
					req.onerror = function () { resolve(null); };
				} catch (e) { resolve(null); }
			});
		});
	}
	function idbPut(key, blob) {
		return idb().then(function (db) {
			if (!db) return false;
			return new Promise(function (resolve) {
				try {
					var tx = db.transaction(DB_STORE, "readwrite");
					tx.objectStore(DB_STORE).put(blob, key);
					tx.oncomplete = function () { resolve(true); };
					tx.onerror = function () { resolve(false); };
					tx.onabort = function () { resolve(false); };
				} catch (e) { resolve(false); }
			});
		});
	}

	function idbDelete(key) {
		return idb().then(function (db) {
			if (!db) return;
			try { db.transaction(DB_STORE, "readwrite").objectStore(DB_STORE).delete(key); } catch (e) {}
		});
	}

	// A pack is named by its content (sha1 in the index, written by the packaging): builds and
	// flavours with the same file use one copy. Without a sha1 the build id stands for it.
	function keyFor(pack) {
		return (pack.sha1 || buildId()) + "-" + (variant === "lite" ? "lite-" : "") + pack.name;
	}

	// A shared browser lock for each pack this page uses, held until the page is gone: the
	// cleanup of another tab leaves such a pack alone. Browsers without locks behave as before.
	function locks() {
		return typeof navigator !== "undefined" && navigator.locks && navigator.locks.request ? navigator.locks : null;
	}
	function lockName(key) {
		return STORE_DIR + "/" + key;
	}
	function holdPack(key) {
		return new Promise(function (resolve) {
			if (!locks()) { resolve(); return; }
			try {
				locks().request(lockName(key), { mode: "shared" }, function () {
					resolve();
					return new Promise(function () {}); // never released by the page itself
				}).catch(function (e) { warn("no lock for " + key + ": " + e); resolve(); });
			} catch (e) { warn("no lock for " + key + ": " + e); resolve(); }
		});
	}
	// remove() only if no open page uses the pack
	async function removeUnused(key, remove) {
		if (!locks()) { await remove(); return; }
		await locks().request(lockName(key), { ifAvailable: true }, async function (lock) {
			if (lock) await remove(); else log("in use by another tab, kept: " + key);
		});
	}

	// Copies staged by earlier builds are never read again and would fill the quota.
	var purgePromise = null;
	function purgeOldBuilds(root) {
		if (purgePromise) return purgePromise;
		purgePromise = (async function () {
			if (buildId() === "dev") return;
			var keep = Object.create(null), i;
			for (var n in packs) keep[keyFor(packs[n])] = true;
			try {
				if (root && root.keys) {
					var old = [];
					for await (var name of root.keys()) if (!keep[name.replace(/\.crswap$/, "")]) old.push(name);
					for (i = 0; i < old.length; ++i) {
						try {
							await removeUnused(old[i].replace(/\.crswap$/, ""), async function () {
								await root.removeEntry(old[i]);
								log("removed old-build pack " + old[i]);
							});
						} catch (e) {}
					}
				}
				var db = await idb();
				if (db) {
					var all = await new Promise(function (resolve) {
						var req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).getAllKeys();
						req.onsuccess = function () { resolve(req.result.map(String)); };
						req.onerror = function () { resolve([]); };
					});
					var groups = Object.create(null); // <pack> and its chunks <pack>/<n>
					all.forEach(function (k) { var b = k.split("/")[0]; if (!keep[b]) (groups[b] = groups[b] || []).push(k); });
					for (var b in groups) {
						await removeUnused(b, function () {
							return new Promise(function (resolve) {
								var tx = db.transaction(DB_STORE, "readwrite"), store = tx.objectStore(DB_STORE);
								groups[b].forEach(function (k) { store.delete(k); });
								tx.oncomplete = tx.onabort = tx.onerror = function () { resolve(); };
							});
						});
					}
				}
			} catch (e) { warn("old-build cleanup failed: " + e); }
		})();
		return purgePromise;
	}

	// The bytes [start, end) of a staged pack, as a Blob. Only that range is touched.
	async function packSlice(pack, start, end) {
		if (pack.mode === "opfs") {
			if (!pack.fileObj) pack.fileObj = await pack.file.getFile();
			return pack.fileObj.slice(start, end);
		}
		if (pack.mode === "idb") {
			var first = Math.floor(start / CHUNK), last = Math.floor((end - 1) / CHUNK), parts = [];
			for (var i = first; i <= last; ++i) {
				var part = await idbGet(keyFor(pack) + "/" + i);
				if (!part) throw new Error("missing chunk " + i + " of " + pack.name);
				parts.push(part);
			}
			return new Blob(parts).slice(start - first * CHUNK, end - first * CHUNK);
		}
		if (pack.mode === "blob") return pack.blob.slice(start, end);
		throw new Error("pack not available: " + pack.name);
	}
	// All versions of one site share the folder of the packs, and each removes the packs of
	// the others when it starts. With two of them open the first one finds its pack gone:
	// then the entry comes from the server, or the pack is stored once more.
	async function packReadRange(pack, start, end) {
		try {
			return await (await packSlice(pack, start, end)).arrayBuffer();
		} catch (e) {
			warn("stored copy of " + pack.name + " cannot be read: " + e);
		}
		try {
			return await remoteRange(pack, start, end);
		} catch (e) {
			warn("" + e);
		}
		if (pack.ready) { // the first of several readers starts it, the others wait for it
			pack.ready = pack.failed = pack.stageStarted = false;
			pack.fileObj = pack.stagePromise = null;
			startStaging(pack, null);
		}
		if (!(await waitForStage(pack, 0))) throw new Error("pack unavailable: " + pack.name);
		return await (await packSlice(pack, start, end)).arrayBuffer();
	}
	function blobForRange(pack, start, end) {
		return packReadRange(pack, start, end).then(function (part) {
			// Read here, not by <audio>: only here a missing copy can be replaced.
			return new Blob([part], { type: "audio/ogg" });
		});
	}

	// ---- remote Range fallback (only used before/without local staging) ----

	async function remoteRange(pack, start, end) {
		if (pack.rangeUnsupported) throw new Error("server does not support Range for " + pack.name);
		var resp;
		try {
			resp = await fetch(pack.url, {
				headers: { Range: "bytes=" + start + "-" + (end - 1) },
				cache: "force-cache"
			});
		} catch (e) {
			throw new Error("range fetch network error for " + pack.name + ": " + e);
		}
		if (resp.status === 206) {
			var buf = await resp.arrayBuffer();
			if (buf.byteLength !== end - start) {
				throw new Error("short range response for " + pack.name + ": " + buf.byteLength + " != " + (end - start));
			}
			return buf;
		}
		if (resp.status === 200) {
			// Server ignored Range and started sending the whole pack. Never buffer a
			// 90-295 MB pack in JS memory: cancel and remember to wait for staging.
			pack.rangeUnsupported = true;
			try { if (resp.body && resp.body.cancel) resp.body.cancel(); } catch (e) {}
			throw new Error("server ignored Range for " + pack.name);
		}
		throw new Error("range fetch failed for " + pack.name + ": HTTP " + resp.status);
	}

	// ---- background staging -------------------------------------------------

	async function fetchPack(pack) {
		var resp = await fetch(pack.url, { cache: "force-cache" });
		if (!resp.ok) throw new Error("HTTP " + resp.status + " for " + pack.url);
		return resp;
	}

	function staged(pack, mode) {
		pack.mode = mode;
		pack.ready = true;
		log("pack ready: " + pack.name + " mode=" + mode + " size=" + pack.size + " variant=" + variant);
		return pack;
	}

	// Hand every chunk of the body to sink(), reading into one reused 1 MB buffer. The
	// default reader allocates an array per chunk, which left the whole download as
	// uncollected garbage in the page at the title screen. sink() must be done with the
	// view (copied it) when its promise resolves.
	async function pumpBody(resp, sink) {
		var reader, buf = null;
		try {
			reader = resp.body.getReader({ mode: "byob" });
			buf = new ArrayBuffer(CHUNK);
		} catch (e) {
			reader = resp.body.getReader();
		}
		try {
			for (;;) {
				var r = await (buf ? reader.read(new Uint8Array(buf)) : reader.read());
				if (r.done) break;
				await sink(r.value);
				if (buf) buf = r.value.buffer;
			}
		} catch (e) {
			try { await reader.cancel(); } catch (e1) {}
			throw e;
		}
	}

	async function stageOpfs(pack, root, resp, onProgress) {
		var key = keyFor(pack);
		var fh = await root.getFileHandle(key, { create: true });
		var w = null, loaded = 0;
		try {
			w = await fh.createWritable();
			await pumpBody(resp, async function (view) {
				await w.write(view);
				loaded += view.byteLength;
				if (onProgress) onProgress(loaded, pack.size);
			});
			if (loaded !== pack.size) throw new Error("staged size mismatch: " + loaded + " != " + pack.size);
			await w.close();
		} catch (e) {
			try { if (w) await w.abort(); } catch (e2) {}
			try { await root.removeEntry(key); } catch (e3) {}
			throw e;
		}
		pack.file = fh;
		return staged(pack, "opfs");
	}

	async function stageIdb(pack, resp, onProgress) {
		if (!(await idb())) throw new Error("IndexedDB unavailable");
		var key = keyFor(pack), n = 0, loaded = 0;
		// One chunk buffer for the whole download: put() copies it before resolving.
		var chunk = new Uint8Array(CHUNK), filled = 0;
		async function put(bytes) {
			if (!(await idbPut(key + "/" + n, bytes))) throw new Error("IndexedDB write failed (storage full?)");
			++n;
		}
		try {
			await pumpBody(resp, async function (view) {
				for (var at = 0; at < view.byteLength;) {
					var take = Math.min(CHUNK - filled, view.byteLength - at);
					chunk.set(view.subarray(at, at + take), filled);
					filled += take;
					at += take;
					if (filled === CHUNK) {
						await put(chunk);
						filled = 0;
					}
				}
				loaded += view.byteLength;
				if (onProgress) onProgress(loaded, pack.size);
			});
			if (filled) await put(chunk.slice(0, filled));
			if (loaded !== pack.size) throw new Error("downloaded size mismatch: " + loaded + " != " + pack.size);
			if (!(await idbPut(key, { size: loaded, chunk: CHUNK }))) throw new Error("IndexedDB write failed (storage full?)");
		} catch (e) {
			for (var i = 0; i < n; ++i) await idbDelete(key + "/" + i);
			throw e;
		}
		return staged(pack, "idb");
	}

	async function stageNowhere(pack) {
		var probe = await fetch(pack.url, { headers: { Range: "bytes=0-0" } });
		if (probe.status === 206) {
			await probe.arrayBuffer();
			pack.mode = "range";
			warn("no usable storage; " + pack.name + " is read per sound with Range requests");
			return pack;
		}
		try { await probe.body.cancel(); } catch (e) {}
		// Last resort: neither storage nor Range. A Blob is held by the browser, not by
		// the JS or Wasm heap.
		pack.blob = await (await fetchPack(pack)).blob();
		if (pack.blob.size !== pack.size) throw new Error("downloaded size mismatch for " + pack.name);
		warn("no usable storage and no Range support; " + pack.name + " is held as a browser Blob");
		return staged(pack, "blob");
	}

	async function stageOne(pack, onProgress) {
		if (pack.stagePromise) return pack.stagePromise;
		pack.stagePromise = (async function () {
			var key = keyFor(pack);
			if (!pack.held) { pack.held = true; await holdPack(key); }
			var root = await opfsRoot();
			await purgeOldBuilds(root);
			if (!locks()) return await stageLocked(pack, key, root, onProgress);
			return await locks().request(lockName(key) + "/store", function () {
				return stageLocked(pack, key, root, onProgress);
			});
		})().catch(function (e) {
			pack.failed = true;
			pack.failedAt = Date.now();
			warn("staging failed for " + pack.name + ": " + e);
			throw e;
		});
		return pack.stagePromise;
	}

	async function stageLocked(pack, key, root, onProgress) {
		// Reuse an existing staged copy (same content), but only if its size
		// matches the EPK index (guards against a partial write from a killed tab).
		if (root) {
			try {
				var fh = await root.getFileHandle(key);
				var f = await fh.getFile();
				if (f && f.size === pack.size) {
					pack.file = fh; pack.fileObj = f;
					log("reused OPFS " + pack.name + " (" + f.size + " B)");
					return staged(pack, "opfs");
				}
			} catch (e) { /* not staged yet */ }
		}
		var meta = await idbGet(key);
		if (meta && meta.size === pack.size && meta.chunk === CHUNK) {
			log("reused IndexedDB " + pack.name + " (" + meta.size + " B)");
			return staged(pack, "idb");
		}
		var full = false;
		// Older Safari has OPFS without createWritable: go straight to IndexedDB.
		if (root && typeof FileSystemFileHandle !== "undefined" && FileSystemFileHandle.prototype.createWritable) {
			var resp = await fetchPack(pack);
			try {
				return await stageOpfs(pack, root, resp, onProgress);
			} catch (e) {
				full = e && e.name === "QuotaExceededError";
				warn("OPFS write failed for " + pack.name + ": " + e);
			}
		}
		if (!full && (await idb())) {
			var resp2 = await fetchPack(pack);
			try {
				return await stageIdb(pack, resp2, onProgress);
			} catch (e) {
				warn("IndexedDB staging failed for " + pack.name + ": " + e);
			}
		}
		return await stageNowhere(pack);
	}

	function startStaging(pack, onProgress) {
		if (pack.stageStarted) return pack.stagePromise;
		pack.stageStarted = true;
		stageOne(pack, onProgress).catch(function () {});
		// allow retry later if the first attempt failed before any bytes existed
		return pack.stagePromise;
	}

	// A pack that could not be stored (no network) is tried again with the next sound, at most every 5 s.
	function revive(pack) {
		if (pack.ready || !pack.failed || Date.now() - pack.failedAt < 5000) return;
		pack.failed = pack.stageStarted = pack.rangeUnsupported = false;
		pack.stagePromise = null;
		startStaging(pack, null);
	}

	function waitForStage(pack, timeoutMs) {
		if (pack.ready) return Promise.resolve(true);
		if (!pack.stagePromise) return Promise.resolve(false);
		if (!(timeoutMs > 0)) {
			return pack.stagePromise.then(function () { return pack.ready; }, function () { return false; });
		}
		return new Promise(function (resolve) {
			var settled = false;
			var timer = setTimeout(function () {
				if (settled) return;
				settled = true; resolve(false);
			}, timeoutMs);
			pack.stagePromise.then(function () {
				if (settled) return;
				settled = true; clearTimeout(timer); resolve(pack.ready);
			}, function () {
				if (settled) return;
				settled = true; clearTimeout(timer); resolve(false);
			});
		});
	}

	function progressFor(pack) {
		return function (loaded, total) {
			try {
				if (window.__eaglerAssetDownloadProgress && total > 0) {
					window.__eaglerAssetDownloadProgress(pack.url, loaded);
				}
			} catch (e) {}
		};
	}

	// Build the in-memory path index for the audio packs described by assetsURI and
	// begin staging their bytes to OPFS/IndexedDB in the background.
	function configure(entriesJson) {
		var entries;
		try {
			entries = typeof entriesJson === "string" ? JSON.parse(entriesJson) : entriesJson;
		} catch (e) {
			warn("bad configure payload: " + e);
			return false;
		}
		if (!entries || !entries.length || !rawIndex()) return false;
		configured = true;
		var found = 0;
		for (var i = 0; i < entries.length; ++i) {
			var e = entries[i];
			var nm = basename(e && e.url);
			if (!/^(sounds|music)\.epk$/i.test(nm)) continue;
			var raw = rawIndex()[nm];
			if (!raw || !raw.entries) {
				warn("no index for " + nm + " (epk-index.js missing this pack)");
				continue;
			}
			var pack = {
				name: nm,
				url: e.url,
				path: e.path || "",
				kind: /music/i.test(nm) ? "music" : "sounds",
				size: Number(raw.size) || 0,
				sha1: /^[0-9a-f]{40}$/.test(raw.sha1) ? raw.sha1 : "",
				entries: raw.entries,
				mode: null, ready: false, failed: false, stageStarted: false,
				stagePromise: null, file: null, fileObj: null, blob: null,
				rangeUnsupported: false
			};
			packs[nm] = pack;
			var prefix = pack.path ? (pack.path.endsWith("/") ? pack.path : pack.path + "/") : "";
			var list = raw.entries;
			for (var j = 0; j < list.length; ++j) {
				var ent = list[j];
				var full = prefix + ent[0];
				if (!index[full]) {
					index[full] = { pack: nm, offset: ent[1], len: ent[2] };
					++indexCount;
				}
			}
			++found;
		}
		if (!found) return false;
		// Start staging in the background (sounds first so effects win any bandwidth
		// contention, music right after; both are streams to disk, not JS buffers).
		var soundPacks = [], musicPacks = [];
		for (var k in packs) (packs[k].kind === "sounds" ? soundPacks : musicPacks).push(packs[k]);
		for (var s = 0; s < soundPacks.length; ++s) {
			startStaging(soundPacks[s], progressFor(soundPacks[s]));
		}
		for (var m = 0; m < musicPacks.length; ++m) {
			// Do not await: music staging runs while the title screen is up.
			startStaging(musicPacks[m], progressFor(musicPacks[m]));
		}
		log("configured: " + indexCount + " audio entries indexed; staging " + soundPacks.length
			+ " sounds + " + musicPacks.length + " music pack(s)");
		return true;
	}

	// ---- public API ---------------------------------------------------------

	function streamUrlLocal(pack, ent, cb) {
		blobForRange(pack, ent.offset, ent.offset + ent.len).then(function (blob) {
			var url = URL.createObjectURL(blob);
			urls[url] = true;
			cb(url);
		}).catch(function (e) {
			warn("local stream failed " + pack.name + ": " + e);
			cb(null);
		});
	}

	function streamUrlRemote(pack, ent, cb, onRemoteFail) {
		remoteRange(pack, ent.offset, ent.offset + ent.len).then(function (buf) {
			var url = URL.createObjectURL(new Blob([buf], { type: "audio/ogg" }));
			urls[url] = true;
			cb(url);
		}).catch(function (e) {
			if (onRemoteFail) onRemoteFail(e); else cb(null);
		});
	}

	var api = {
		isIndexed: function () {
			return !!(configured && indexCount > 0);
		},
		configure: configure,
		has: function (path) {
			return !!index[path];
		},
		paths: function () {
			return Object.keys(index);
		},
		read: function (path, cb) {
			var ent = index[path];
			if (!ent) { cb(null); return; }
			var pack = packs[ent.pack];
			if (!pack) { cb(null); return; }
			revive(pack);
			function local() {
				return packReadRange(pack, ent.offset, ent.offset + ent.len);
			}
			function remote() {
				return remoteRange(pack, ent.offset, ent.offset + ent.len);
			}
			function finish(promise) {
				promise.then(function (buf) { cb(buf); }).catch(function (e) {
					warn("read failed " + path + ": " + e);
					cb(null);
				});
			}
			if (pack.ready) { finish(local()); return; }
			if (pack.stagePromise && !pack.failed) {
				// Small entry: try a direct Range read now so first-play sounds do not
				// wait for the whole pack, then fall back to waiting for staging.
				remote().then(function (buf) {
					cb(buf);
				}).catch(function () {
					finish(waitForStage(pack, 0).then(function (ok) {
						if (!ok) throw new Error("pack unavailable: " + pack.name);
						return local();
					}));
				});
				return;
			}
			finish(remote());
		},
		streamUrl: function (path, cb) {
			var ent = index[path];
			if (!ent) { cb(null); return; }
			var pack = packs[ent.pack];
			if (!pack) { cb(null); return; }
			revive(pack);
			var called = false;
			function ok(url) { if (called) return; called = true; cb(url); }
			if (pack.ready) {
				blobForRange(pack, ent.offset, ent.offset + ent.len).then(function (blob) {
					var url = URL.createObjectURL(blob);
					urls[url] = true;
					ok(url);
				}).catch(function (e) {
					warn("local streamUrl failed " + path + ": " + e);
					ok(null);
				});
				return;
			}
			function remoteOrWait() {
				streamUrlRemote(pack, ent, ok, function () {
					// Range unavailable/failed: wait for the background staging.
					if (pack.stagePromise) {
						waitForStage(pack, 0).then(function (ready) {
							if (!ready) { ok(null); return; }
							blobForRange(pack, ent.offset, ent.offset + ent.len).then(function (blob) {
								var url = URL.createObjectURL(blob);
								urls[url] = true;
								ok(url);
							}).catch(function (e) {
								warn("streamUrl after stage failed " + path + ": " + e);
								ok(null);
							});
						});
					} else {
						ok(null);
					}
				});
			}
			if (pack.stagePromise && !pack.failed) {
				// Try a quick direct Range fetch of just this track first (music starts
				// long before the 295 MB pack may finish on a slow link); if the server
				// ignores Range, wait for staging.
				if (pack.rangeUnsupported) {
					waitForStage(pack, 0).then(function (ready) {
						if (!ready) { ok(null); return; }
						blobForRange(pack, ent.offset, ent.offset + ent.len).then(function (blob) {
							var url = URL.createObjectURL(blob);
							urls[url] = true;
							ok(url);
						}).catch(function () { ok(null); });
					});
				} else {
					remoteOrWait();
				}
			} else {
				streamUrlRemote(pack, ent, ok, null);
			}
		},
		releaseUrl: function (url) {
			if (!url || !urls[url]) return;
			delete urls[url];
			try { URL.revokeObjectURL(url); } catch (e) {}
		},
		stats: function () {
			var out = { build: buildId(), variant: variant, configured: configured, indexEntries: indexCount, packs: {} };
			for (var k in packs) {
				var p = packs[k];
				out.packs[k] = {
					mode: p.mode, size: p.size, ready: p.ready, failed: p.failed,
					rangeUnsupported: p.rangeUnsupported,
					kind: p.kind, entries: p.entries ? p.entries.length : 0
				};
			}
			return out;
		},
		_build: function () { return buildId(); }
	};
	window.__eaglerEpkStore = api;

})();
}
// The game folder: MirrorFilesystem keeps the files in memory, this keeps the database behind it up to date. Used by the page and by the server's worker.
self.__eaglerMirror = {
	open: function (name, world, cb) {
		var rq;
		try { rq = indexedDB.open(name); } catch (e) { return cb({ error: e }); }
		rq.onupgradeneeded = function () { rq.result.createObjectStore("filesystem"); };
		rq.onblocked = function () { cb({ error: "locked" }); };
		rq.onerror = function () { cb({ error: rq.error || "unknown" }); };
		rq.onsuccess = function () { cb({ db: rq.result, world: world ? world + "/" : null, dirty: new Map(), ready: new Map(), hold: !!world, writing: false, timer: 0, tries: 0, waiting: [] }); };
	},
	// all: with the contents of a world that is not open here
	load: function (m, folder, all, cb) {
		var tx = m.db.transaction("filesystem", "readonly"), s = tx.objectStore("filesystem"), r = { keys: [], data: [] };
		var keys = s.getAllKeys(folder ? IDBKeyRange.bound(folder + "/", folder + "/\uffff") : null);
		keys.onsuccess = function () {
			r.keys = keys.result.filter(function (k) { return typeof k === "string"; });
			r.keys.forEach(function (k, i) {
				if (!all && (k.startsWith("backups/") || k.startsWith("saves/") && k.split("/").length > 3 && !(m.world && k.startsWith(m.world)))) return;
				var g = s.get(k);
				g.onsuccess = function () { r.data[i] = g.result ? g.result.data : null; };
			});
		};
		tx.oncomplete = function () { cb(r); };
		tx.onabort = function () { cb({ error: tx.error || "aborted" }); };
	},
	put: function (m, path, data) {
		m.dirty.set(path, data);
		if (!m.hold && !m.timer) m.timer = setTimeout(function () { m.timer = 0; self.__eaglerMirror.commit(m); }, 0);
	},
	// Everything put since the last commit goes to the database together. The server's worker commits only whole snapshots of the world (hold).
	commit: function (m, cb) {
		m.dirty.forEach(function (v, k) { m.ready.set(k, v); });
		m.dirty = new Map();
		if (cb) m.waiting.push(cb);
		self.__eaglerMirror.flush(m);
	},
	flush: function (m) {
		if (m.writing) return;
		var w = m.waiting;
		if (!m.ready.size) { m.waiting = []; return w.forEach(function (f) { f({ ok: true }); }); }
		var d = m.ready, done = false;
		function end(e) {
			if (done) return;
			done = true;
			m.writing = false;
			if (e) {
				console.error("[storage] could not save " + d.size + " files: " + e);
				d.forEach(function (v, k) { if (!m.ready.has(k)) m.ready.set(k, v); });
				if (++m.tries % 3) return void setTimeout(function () { self.__eaglerMirror.flush(m); }, 500);
				m.waiting = [];
				return w.forEach(function (f) { f({ ok: false }); }); // the files stay in the queue and are tried again with the next write
			}
			m.tries = 0;
			self.__eaglerMirror.flush(m);
		}
		m.ready = new Map();
		m.writing = true;
		try {
			var tx = m.db.transaction("filesystem", "readwrite"), s = tx.objectStore("filesystem");
			tx.oncomplete = function () { end(null); };
			tx.onabort = function () { end(tx.error || "aborted"); };
			d.forEach(function (v, k) { v ? s.put({ path: k, data: v.buffer }, k) : s.delete(k); });
		} catch (e) { end(e); }
	},
	sync: function (m, cb) { self.__eaglerMirror.commit(m, cb); }
};
// Export and import of worlds, the same file in every port from 1.13.2 on. It works on the browser's database directly, file by file, so that a large
// world is never in memory as a whole. The game's screens start it and ask for its state (WorldIO.java). Our storage has one file per chunk,
// <region|entities|poi>/c.<x>.<z>.dat (zlib); a normal Minecraft world has region files; the EPK files of 1.12.2 and older have level<dimension>/<12 hex digits>.dat (gzip).
(function () {
	"use strict";
	const MB = 1048576, STORE = "filesystem";
	const LIMIT = { entries: 400000, file: 512 * MB, nbt: 64 * MB, total: 4000 * MB, path: 400, depth: 512 };
	const REGION = /^((?:.*\/)?(?:region|entities|poi)\/)r\.(-?\d{1,7})\.(-?\d{1,7})\.mca$/;
	const CHUNK = /^((?:.*\/)?(?:region|entities|poi)\/)c\.(-?\d{1,8})\.(-?\d{1,8})\.dat$/;
	const EXTERNAL = /^(?:.*\/)?(?:region|entities|poi)\/c\.-?\d+\.-?\d+\.mcc$/;
	const OLD_CHUNK = /^level(-?\d{1,6})\/([0-9A-F]{12})\.dat$/;
	/** A player's file from 1.7.6 on. */
	const PLAYER = /^playerdata\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.dat(?:_old)?$/;
	const OLD_PLAYER = /^(advancements|stats|player)\/([A-Za-z0-9_]{1,16})\.(json|dat)$/;
	const SKIP = /^(session\.lock|level\.dat_mcr|worlds_list\.txt)$|\.mcr$/;

	/** Its message is for the player. */
	class Refused extends Error { }
	class Cancelled extends Error { }
	const refuse = s => { throw new Refused(s); };
	const CUT = "The file is damaged or not complete.";

	// ---- bytes

	const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; ++k) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
	function crc32(b) {
		let c = -1;
		for (let i = 0, n = b.length; i < n; ++i) c = TABLE[(c ^ b[i]) & 255] ^ c >>> 8;
		return ~c >>> 0;
	}
	function adler32(b) {
		let x = 1, y = 0;
		for (let i = 0, n = b.length; i < n;) {
			const e = Math.min(n, i + 3800);
			for (; i < e; ++i) y += x += b[i];
			x %= 65521;
			y %= 65521;
		}
		return (y * 65536 + x) >>> 0;
	}
	/** Ours from 1.13.2 on know a player by the id that Java makes from the name (UUID.nameUUIDFromBytes, a MD5). */
	function playerId(name) {
		const t = utf8("OfflinePlayer:" + name), n = t.length + 72 >> 6, b = new Uint8Array(n * 64), v = view(b), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
		const turn = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
		b.set(t);
		b[t.length] = 128;
		v.setUint32(n * 64 - 8, t.length * 8, true);
		for (let k = 0; k < n; ++k) {
			let [x, y, z, w] = h;
			for (let i = 0; i < 64; ++i) {
				const r = i >> 4, f = r === 0 ? y & z | ~y & w : r === 1 ? w & y | ~w & z : r === 2 ? y ^ z ^ w : z ^ (y | ~w), at = r === 0 ? i : r === 1 ? 5 * i + 1 & 15 : r === 2 ? 3 * i + 5 & 15 : 7 * i & 15;
				const q = x + f + Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) + v.getUint32(k * 64 + at * 4, true) | 0, s = turn[r * 4 + (i & 3)];
				[x, y, z, w] = [w, y + (q << s | q >>> 32 - s) | 0, y, z];
			}
			[x, y, z, w].forEach((q, i) => h[i] = h[i] + q | 0);
		}
		const o = new Uint8Array(16);
		h.forEach((q, i) => view(o).setInt32(i * 4, q, true));
		o[6] = o[6] & 15 | 48;
		o[8] = o[8] & 63 | 128;
		return [...o].map((q, i) => (i === 4 || i === 6 || i === 8 || i === 10 ? "-" : "") + q.toString(16).padStart(2, "0")).join("");
	}
	const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
	const utf8 = s => new TextEncoder().encode(s);
	function concat(parts, size) {
		if (parts.length === 1) return parts[0];
		const out = new Uint8Array(size);
		let p = 0;
		for (const q of parts) { out.set(q, p); p += q.length; }
		return out;
	}
	async function pipe(b, transform, max) {
		const w = transform.writable.getWriter(), r = transform.readable.getReader(), parts = [];
		w.write(b).catch(() => { });
		w.close().catch(() => { });
		let size = 0;
		for (;;) {
			const q = await r.read();
			if (q.done) return concat(parts, size);
			if ((size += q.value.length) > max) {
				r.cancel().catch(() => { });
				refuse("The file holds more data than it says. It was not imported.");
			}
			parts.push(q.value);
		}
	}
	const inflate = (b, format, max) => pipe(b, new DecompressionStream(format), max);
	const deflate = b => pipe(b, new CompressionStream("deflate"), Infinity);

	/** The compressed data of a gzip file, without head and end. */
	function gzipBody(b) {
		if (b.length < 18 || b[0] !== 31 || b[1] !== 139 || b[2] !== 8) throw new Error("no gzip");
		let p = 10;
		if (b[3] & 4) p += 2 + b[p] + b[p + 1] * 256;
		if (b[3] & 8) while (b[p++]);
		if (b[3] & 16) while (b[p++]);
		if (b[3] & 2) p += 2;
		return b.subarray(p, b.length - 8);
	}
	function zlibOf(body, plain) {
		const out = new Uint8Array(body.length + 6);
		out[0] = 0x78;
		out[1] = 1;
		out.set(body, 2);
		view(out).setUint32(body.length + 2, adler32(plain));
		return out;
	}
	/** The LZ4 blocks of lz4-java, which Minecraft writes from 1.20.5 on if a server is set so. */
	function lz4(b, max) {
		const parts = [], v = view(b);
		let p = 0, size = 0;
		while (p < b.length) {
			if (String.fromCharCode(...b.subarray(p, p + 8)) !== "LZ4Block") throw new Error("no LZ4");
			const method = b[p + 8] & 0xF0, packed = v.getInt32(p + 9, true), plain = v.getInt32(p + 13, true);
			p += 21;
			if (plain === 0) break;
			if (packed < 0 || plain < 0 || p + packed > b.length || (size += plain) > max) throw new Error("LZ4 size");
			if (method === 0x10) {
				if (packed !== plain) throw new Error("LZ4 size");
				parts.push(b.subarray(p, p + packed));
			} else if (method === 0x20) {
				const out = new Uint8Array(plain), end = p + packed;
				let i = p, o = 0;
				const more = n => { if (n === 15) { let q; do n += q = b[i++]; while (q === 255 && i < end); } return n; };
				while (i < end) {
					const t = b[i++], lit = more(t >> 4);
					if (i + lit > end || o + lit > plain) throw new Error("LZ4 literals");
					out.set(b.subarray(i, i + lit), o);
					i += lit;
					o += lit;
					if (i >= end) break;
					const back = b[i] | b[i + 1] << 8;
					i += 2;
					const len = more(t & 15) + 4;
					if (!back || back > o || o + len > plain) throw new Error("LZ4 match");
					for (let k = 0; k < len; ++k, ++o) out[o] = out[o - back];
				}
				if (o !== plain) throw new Error("LZ4 end");
				parts.push(out);
			} else throw new Error("LZ4 method");
			p += packed;
		}
		return concat(parts, parts.reduce((n, q) => n + q.length, 0));
	}

	// ---- NBT: goes through the whole tag, so that a broken one is noticed, and notes where single values are

	const SIZES = [0, 1, 2, 4, 8, 4, 8];
	/** Values of compounds in compounds down to the given depth: "Data/LevelName" -> { type, at, end, value }. */
	function nbt(b, depth) {
		const v = view(b), found = Object.create(null);
		let p = 0;
		const text = () => { const n = v.getUint16(p); p += 2 + n; if (p > b.length) throw new Error("NBT ends"); return readName(b.subarray(p - n, p)); };
		function skip(type, path, level) {
			if (level > LIMIT.depth) throw new Error("NBT too deep");
			const at = p;
			if (type > 0 && type < 7) {
				if (path !== null) found[path] = { type, at, end: at + SIZES[type], value: type === 1 ? v.getInt8(p) : type === 2 ? v.getInt16(p) : type === 3 ? v.getInt32(p) : type === 4 ? Number(v.getBigInt64(p)) : type === 5 ? v.getFloat32(p) : v.getFloat64(p) };
				p += SIZES[type];
			} else if (type === 8) {
				const n = v.getUint16(p);
				p += 2 + n;
				if (path !== null && p <= b.length) found[path] = { type, at, end: p, value: readName(b.subarray(at + 2, p)) };
			} else if (type === 7 || type === 11 || type === 12) {
				const n = v.getInt32(p);
				if (n < 0) throw new Error("NBT array");
				p += 4 + n * (type === 7 ? 1 : type === 11 ? 4 : 8);
				if (type === 11 && n === 4 && path !== null && p <= b.length) found[path] = { type, at, end: p, value: null };
			} else if (type === 9) {
				const of = b[p], n = v.getInt32(p + 1);
				p += 5;
				if (path !== null) found[path] = { type, at, end: p, value: n };
				if (n > 0) {
					if (of === 0 || of > 12) throw new Error("NBT list");
					if (of < 7) p += n * SIZES[of]; else for (let i = 0; i < n; ++i) skip(of, null, level + 1);
				}
			} else if (type === 10) {
				if (path !== null) found[path] = { type, at, end: at, value: null };
				for (;;) {
					if (p >= b.length) throw new Error("NBT ends");
					const t = b[p++];
					if (t === 0) break;
					if (path !== null && level < depth) {
						const n = text();
						skip(t, path ? path + "/" + n : n, level + 1);
					} else {
						p += 2 + v.getUint16(p);
						skip(t, null, level + 1);
					}
				}
			} else throw new Error("NBT type " + type);
			if (p > b.length) throw new Error("NBT ends");
		}
		if (b.length < 4 || b[p++] !== 10) throw new Error("NBT: no compound");
		text();
		skip(10, "", 0);
		return found;
	}
	// Java's own UTF-8: a null is two bytes, letters beyond 65535 are two times three
	function readName(b) {
		let s = "";
		for (let i = 0; i < b.length;) {
			const c = b[i++];
			s += String.fromCharCode(c < 128 ? c : c < 224 ? (c & 31) << 6 | b[i++] & 63 : (c & 15) << 12 | (b[i++] & 63) << 6 | b[i++] & 63);
		}
		return s;
	}
	function writeName(s) {
		const o = [];
		for (let i = 0; i < s.length; ++i) {
			const c = s.charCodeAt(i);
			if (c && c < 128) o.push(c); else if (c < 2048) o.push(192 | c >> 6, 128 | c & 63); else o.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63);
		}
		return Uint8Array.from([o.length >> 8, o.length & 255, ...o]);
	}

	/** level.dat: what is in it, or an error. */
	async function readLevel(b) {
		const plain = await inflate(b, "gzip", LIMIT.nbt), f = nbt(plain, 3), get = k => f["Data/" + k] ? f["Data/" + k].value : null;
		if (!f.Data || f.Data.type !== 10) throw new Error("no Data");
		return { plain, fields: f, name: get("LevelName"), dataVersion: typeof get("DataVersion") === "number" ? get("DataVersion") : 0, version: get("Version/Name") };
	}
	/** level.dat with another name and today's date, everything else byte for byte the same. */
	async function renameLevel(level, name) {
		const put = [], f = level.fields, at = f.Data.at, b = level.plain;
		const n = writeName(name), t = new Uint8Array(8);
		view(t).setBigInt64(0, BigInt(Date.now()));
		const set = (key, type, value) => {
			const old = f["Data/" + key];
			if (old && old.type === type) put.push([old.at, old.end, value]);
			else if (!old) put.push([at, at, concat([Uint8Array.of(type), writeName(key), value], 1 + 2 + key.length + value.length)]);
		};
		set("LevelName", 8, n);
		set("LastPlayed", 4, t);
		put.sort((x, y) => x[0] - y[0]);
		const parts = [];
		let p = 0;
		for (const [from, to, value] of put) { parts.push(b.subarray(p, from), value); p = to; }
		parts.push(b.subarray(p));
		return pipe(concat(parts, parts.reduce((s, q) => s + q.length, 0)), new CompressionStream("gzip"), Infinity);
	}

	// ---- database

	const ask = rq => new Promise((ok, no) => { rq.onsuccess = () => ok(rq.result); rq.onerror = () => no(rq.error); });
	const range = folder => IDBKeyRange.bound(folder + "/", folder + "/\uffff");
	async function openDb(name) {
		const rq = indexedDB.open(name);
		rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
		return ask(rq);
	}
	const keysOf = (db, folder) => ask(db.transaction(STORE).objectStore(STORE).getAllKeys(range(folder)));
	async function read(db, keys) {
		const s = db.transaction(STORE).objectStore(STORE);
		const rows = await Promise.all(keys.map(k => ask(s.get(k))));
		return rows.map((r, i) => r && r.data ? new Uint8Array(r.data) : refuse("A part of the world is missing in the browser's storage: " + keys[i]));
	}
	function change(db, action) {
		return new Promise((ok, no) => {
			const tx = db.transaction(STORE, "readwrite");
			tx.oncomplete = () => ok();
			tx.onabort = () => no(tx.error || new Error("aborted"));
			action(tx.objectStore(STORE));
		});
	}
	const remove = (db, folder) => change(db, s => s.delete(range(folder)));
	/** Collects files and stores a few megabytes at a time. */
	class Writer {
		constructor(db, folder) { this.db = db; this.folder = folder; this.list = []; this.size = 0; this.total = 0; }
		async put(path, b) {
			this.list.push([this.folder + "/" + path, b.byteLength === b.buffer.byteLength ? b.buffer : b.slice().buffer]);
			this.size += b.length;
			if ((this.total += b.length) > LIMIT.total) refuse("This world is too large for the browser.");
			if (this.size > 4 * MB || this.list.length >= 512) await this.flush();
		}
		async flush() {
			const l = this.list;
			this.list = [];
			this.size = 0;
			if (l.length) await change(this.db, s => l.forEach(([path, data]) => s.put({ path, data }, path)));
		}
	}

	// ---- one job at a time; the screens look at this

	const io = { cfg: null, phase: "idle", text: "", done: 0, total: 0, name: "", folder: "", notes: "", source: null, stop: false, job: 0 };
	const step = n => { io.done += n; if (io.stop) throw new Cancelled(); };
	function run(phase, action) {
		const job = ++io.job;
		Object.assign(io, { phase, text: "", done: 0, total: 0, notes: "", stop: false });
		return action().then(p => { if (io.job === job) io.phase = p; }, e => {
			if (io.job !== job) return;
			io.source = null;
			if (e instanceof Cancelled) return void (io.phase = "idle");
			console.error("[worlds] " + phase + ": " + (e && e.stack || e));
			io.text = e instanceof Refused ? e.message : e && e.name === "QuotaExceededError" ? "The browser's storage is full. Nothing was imported." : "It did not work: " + (e && e.message || e);
			io.phase = "error";
		});
	}
	const lock = (name, action) => typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request(name, { ifAvailable: true }, l => l ? action() : false) : action();

	// ---- reading archives. A source has files() (path, size, get) and is read twice: first to check everything, then to store it.

	/** A path inside the archive, or a refusal: nothing may point outside of the world's folder. */
	function cleanPath(name) {
		let s = name.replace(/\\/g, "/").replace(/^(\.\/)+/, "");
		if (!s || s.length > LIMIT.path || s.startsWith("/") || /[\u0000-\u001f\uffff]/.test(s) || /^[A-Za-z]:/.test(s) || s.split("/").some(p => !p || p === "." || p === ".."))
			refuse("The file contains a file name that is not allowed. It was not imported.");
		return s;
	}
	const slice = async (file, from, size) => {
		if (from < 0 || from + size > file.size) refuse(CUT);
		return new Uint8Array(await file.slice(from, from + size).arrayBuffer());
	};

	async function zipSource(file) {
		const tail = await slice(file, Math.max(0, file.size - 65557), Math.min(file.size, 65557)), t = view(tail);
		let e = tail.length - 22;
		while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) --e;
		if (e < 0) refuse(CUT);
		let count = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), from = t.getUint32(e + 16, true);
		if ((count === 0xFFFF || size === 0xFFFFFFFF || from === 0xFFFFFFFF) && e >= 20 && t.getUint32(e - 20, true) === 0x07064b50) {
			const z = view(await slice(file, Number(t.getBigUint64(e - 12, true)), 56));
			if (z.getUint32(0, true) !== 0x06064b50) refuse(CUT);
			count = Number(z.getBigUint64(32, true));
			size = Number(z.getBigUint64(40, true));
			from = Number(z.getBigUint64(48, true));
		}
		if (count > LIMIT.entries || size > 128 * MB) refuse("The file contains too many files.");
		const d = await slice(file, from, size), v = view(d), all = [], names = new Set();
		let p = 0, total = 0;
		for (let i = 0; i < count; ++i) {
			if (p + 46 > size || v.getUint32(p, true) !== 0x02014b50) refuse(CUT);
			const n = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), next = p + 46 + n + x + v.getUint16(p + 32, true);
			if (next > size) refuse(CUT);
			const f = { path: new TextDecoder().decode(d.subarray(p + 46, p + 46 + n)), flags: v.getUint16(p + 8, true), method: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), from: v.getUint32(p + 42, true) };
			for (let q = p + 46 + n, end = q + x; q + 4 <= end;) { // zip64
				const id = v.getUint16(q, true), len = v.getUint16(q + 2, true);
				if (q + 4 + len > end) break;
				if (id === 1) {
					let r = q + 4;
					for (const k of ["size", "packed", "from"]) if (f[k] === 0xFFFFFFFF && r + 8 <= q + 4 + len) { f[k] = Number(v.getBigUint64(r, true)); r += 8; }
				}
				q += 4 + len;
			}
			p = next;
			if (/[\/\\]$/.test(f.path) && !f.size) { cleanPath(f.path.replace(/[\/\\]+$/, "") || "/"); continue; }
			f.path = cleanPath(f.path);
			if (f.path.startsWith("__MACOSX/") || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/.test(f.path)) continue;
			if (f.flags & 1) refuse("The file is protected with a password.");
			if (f.method !== 0 && f.method !== 8) refuse("The file is packed in a way that is not supported. Pack it as a normal zip file.");
			if (names.has(f.path)) refuse(CUT);
			names.add(f.path);
			if (f.size > LIMIT.file || (total += f.size) > LIMIT.total) refuse("The file is too large to import: it would unpack to more than the browser can hold.");
			f.get = async () => {
				const h = view(await slice(file, f.from, 30));
				if (h.getUint32(0, true) !== 0x04034b50) refuse(CUT);
				const raw = await slice(file, f.from + 30 + h.getUint16(26, true) + h.getUint16(28, true), f.packed);
				let b;
				try { b = f.method ? await inflate(raw, "deflate-raw", f.size) : raw; } catch (e) { if (e instanceof Refused) throw e; refuse(CUT); }
				if (b.length !== f.size || crc32(b) !== f.crc) refuse(CUT);
				return b;
			};
			all.push(f);
		}
		// the world is where level.dat is, not deeper than necessary
		const depth = s => s.split("/").length, roots = all.filter(f => /(^|\/)level\.dat(_old)?$/.test(f.path)).map(f => f.path.replace(/level\.dat(_old)?$/, ""));
		if (!roots.length) refuse("There is no Minecraft world in this file (no level.dat).");
		const least = Math.min(...roots.map(depth)), at = [...new Set(roots.filter(r => depth(r) === least))];
		if (at.length > 1) refuse("There are " + at.length + " worlds in this file. Pack one of them alone.");
		const inside = all.filter(f => f.path.startsWith(at[0]));
		inside.forEach(f => f.path = f.path.slice(at[0].length));
		return { kind: "zip", files: async function* () { yield* inside; }, find: path => inside.find(f => f.path === path) };
	}

	/** Reads on through a file without keeping more than a piece of it. */
	class BlobReader {
		constructor(file, at) { this.file = file; this.at = at; this.part = new Uint8Array(0); this.p = 0; }
		async need(n) {
			if (this.p + n > this.part.length) {
				this.part = await slice(this.file, this.at + this.p, Math.max(n, Math.min(MB, this.file.size - this.at - this.p)));
				this.at += this.p;
				this.p = 0;
			}
			return this.part.subarray(this.p, this.p += n);
		}
		async skip(n) { this.p += n; if (this.at + this.p > this.file.size) refuse(CUT); }
	}
	class StreamReader {
		constructor(stream) { this.r = stream.getReader(); this.parts = []; this.have = 0; this.sum = 0; }
		async need(n) {
			while (this.have < n) {
				let q;
				try { q = await this.r.read(); } catch (e) { refuse(CUT); }
				if (q.done) refuse(CUT);
				if ((this.sum += q.value.length) > LIMIT.total) refuse("The file is too large to import: it would unpack to more than the browser can hold.");
				this.parts.push(q.value);
				this.have += q.value.length;
			}
			const out = new Uint8Array(n);
			for (let p = 0; p < n;) {
				const q = this.parts[0], k = Math.min(q.length, n - p);
				out.set(q.subarray(0, k), p);
				p += k;
				if (k === q.length) this.parts.shift(); else this.parts[0] = q.subarray(k);
			}
			this.have -= n;
			return out;
		}
		async skip(n) { while (n > 0) { const k = Math.min(n, 65536); await this.need(k); n -= k; } }
	}
	async function epkSource(file) {
		const text = b => String.fromCharCode(...b), h = new BlobReader(file, 8);
		if (!/^ver2\./.test(text(await h.need((await h.need(1))[0])))) refuse("This kind of EPK file is not supported.");
		await h.skip((await h.need(1))[0]);
		await h.skip(view(await h.need(2)).getUint16(0));
		await h.skip(8);
		const count = view(await h.need(4)).getUint32(0), pack = text(await h.need(1)), from = h.at + h.p;
		if (count > LIMIT.entries) refuse("The file contains too many files.");
		if (pack !== "0" && pack !== "G" && pack !== "Z") refuse("This kind of EPK file is not supported.");
		// what follows the compressed part is the end mark
		const end = await slice(file, file.size - 8, 8);
		if (text(end) !== ":::YEE:>") refuse(CUT);
		const source = { kind: "epk", type: null };
		source.files = async function* () {
			const r = pack === "0" ? new BlobReader(file, from) : new StreamReader(file.slice(from, file.size - 8).stream().pipeThrough(new DecompressionStream(pack === "G" ? "gzip" : "deflate")));
			const names = new Set();
			for (let i = 0; ; ++i) {
				const tag = text(await r.need(4));
				if (tag === "END$") { if (i !== count) refuse(CUT); return; }
				if (tag !== "HEAD" && tag !== "FILE" || i >= count) refuse(CUT);
				const name = new TextDecoder().decode(await r.need((await r.need(1))[0])), size = view(await r.need(4)).getUint32(0);
				if (tag === "HEAD") {
					if (size > 65536) refuse(CUT);
					const value = text(await r.need(size));
					if (text(await r.need(1)) !== ">") refuse(CUT);
					if (name === "file-type") source.type = value;
					if (i === 0 && (name !== "file-type" || !/^epk\/world\d+$/.test(value))) refuse("There is no Minecraft world in this EPK file.");
					continue;
				}
				if (i === 0) refuse("There is no Minecraft world in this EPK file.");
				if (size < 5) refuse(CUT);
				if (size > LIMIT.file) refuse("The file is too large to import: it would unpack to more than the browser can hold.");
				const f = { path: cleanPath(name), size: size - 5 };
				if (names.has(f.path)) refuse(CUT);
				names.add(f.path);
				let taken = false;
				f.get = async () => {
					taken = true;
					const crc = view(await r.need(4)).getUint32(0), b = (await r.need(size - 5)).slice();
					if (crc32(b) !== crc || text(await r.need(1)) !== ":") refuse(CUT);
					return b;
				};
				yield f;
				if (!taken) await r.skip(size);
				if (text(await r.need(1)) !== ">") refuse(CUT);
			}
		};
		return source;
	}

	// ---- import

	/** Looks at the file: which world, which version, whether this version of the game takes it. Changes nothing. */
	async function inspect(file) {
		const c = io.cfg;
		if (file.size < 22) refuse(CUT);
		const head = String.fromCharCode(...await slice(file, 0, 8));
		const s = head === "EAGPKG$$" ? await epkSource(file) : head.startsWith("PK") ? await zipSource(file) : refuse("This file is neither an EPK world nor a zip file with a Minecraft world.");
		const levels = {}, names = {};
		let sum = 0, n = 0;
		for await (const f of s.files()) {
			if (io.stop) throw new Cancelled();
			++n;
			if ((sum += f.size) > LIMIT.total) refuse("The file is too large to import: it would unpack to more than the browser can hold.");
			const m = OLD_PLAYER.exec(f.path);
			if (m && m[1] !== "player") names[m[2].toLowerCase()] = m[2];
			if (f.path !== "level.dat" && f.path !== "level.dat_old") continue;
			if (f.size > LIMIT.nbt) refuse(CUT);
			const b = await f.get();
			try { levels[f.path] = await readLevel(b); } catch (e) { console.warn("[worlds] " + f.path + " cannot be read: " + e.message); }
		}
		const l = levels["level.dat"] || levels["level.dat_old"];
		if (!l) refuse("The world's level.dat is missing or cannot be read.");
		const from = l.version ? "Minecraft " + l.version : l.dataVersion ? "another version of Minecraft" : "an old version of Minecraft";
		if (l.dataVersion > c.dataVersion) refuse("This world is from " + from + ", which is newer than " + c.version + ". A world cannot go back to an older version. The file has not been changed.");
		if (l.dataVersion < c.oldest) refuse("This world is from " + from + ". Minecraft " + c.version + " takes worlds from " + c.oldestName + " on here. "
			+ (c.oldest === 1343 && l.dataVersion < 1343 ? "Open it in 1.12.2, save it there and export it again." : "The file has not been changed."));
		s.level = l;
		s.levels = levels;
		s.names = names;
		s.size = sum;
		s.count = n;
		s.notes = levels["level.dat"] ? [] : ["The world's level.dat could not be read, the older copy beside it was taken. The last minutes may be missing."];
		return s;
	}

	async function importWorld(s, name) {
		const c = io.cfg, notes = s.notes.slice(), count = { bad: 0, open: 0, lived: 0, chunks: 0 };
		if (typeof navigator !== "undefined" && navigator.storage && navigator.storage.estimate) {
			const e = await navigator.storage.estimate().catch(() => null);
			if (e && e.quota - e.usage < s.size) refuse("There is not enough free space in the browser's storage: the world needs " + Math.ceil(s.size / MB) + " MB, " + Math.max(0, Math.floor((e.quota - e.usage) / MB)) + " MB are free. Nothing was imported.");
		}
		io.total = s.size;
		const db = await openDb(c.db);
		try {
			const base = name.replace(/[\u0000-\u001f\uffff\\\/:*?"<>|.]/g, "_").trim().slice(0, 60).trim() || "World";
			for (let i = 0; i < 1000; ++i) {
				const folder = base + (i ? " (" + i + ")" : ""), path = "saves/" + folder;
				const ok = await lock(c.lock + folder, async () => {
					if ((await ask(db.transaction(STORE).objectStore(STORE).count(range(path)))) > 0) return false;
					pending(l => l.concat(folder));
					try {
						await store(s, new Writer(db, path), name, count);
					} catch (e) {
						// half a world must not stay; if even that fails, sweep() does it later (without level.dat it is not in the list)
						await remove(db, path).then(() => pending(l => l.filter(f => f !== folder)), x => console.error("[worlds] could not remove the rest: " + x));
						throw e;
					}
					pending(l => l.filter(f => f !== folder));
					return true;
				});
				if (!ok) continue;
				io.folder = folder;
				if (count.bad) notes.push(count.bad === 1 ? "A damaged chunk could not be read. The game will generate it anew." : count.bad + " damaged chunks could not be read. The game will generate them anew.");
				if (count.open) notes.push(count.open + " chunks at the edge of this world were never finished by the old version" + (count.lived ? ", players were near " + count.lived + " of them" : "")
					+ ". Minecraft generates such chunks anew when it converts the world. The original stays as it is in your file: keep it.");
				if (s.size > 1000 * MB) notes.push("This world is very large. It may not fit into the browser's memory when you open it.");
				io.notes = notes.join("\n");
				return;
			}
			refuse("No free folder was found for this world.");
		} finally {
			db.close();
		}
	}

	async function store(s, w, name, count) {
		const c = io.cfg;
		/** One chunk, whatever it was packed with, as zlib. */
		const chunk = async (path, type, b, old) => {
			let plain, z = b;
			try {
				if (type === 2) plain = await inflate(b, "deflate", LIMIT.nbt);
				else if (type === 1) z = zlibOf(gzipBody(b), plain = await inflate(b, "gzip", LIMIT.nbt));
				else z = await deflate(plain = type === 3 ? b : type === 4 ? lz4(b, LIMIT.nbt) : null);
				const f = nbt(plain, 2), get = k => f[k] ? f[k].value : 0;
				if (get("DataVersion") > c.dataVersion) refuse("Parts of this world are from a newer version of Minecraft. It was not imported, the file has not been changed.");
				if (old && get("DataVersion") < 1444 && f.Level && !(get("Level/TerrainPopulated") && get("Level/LightPopulated"))) {
					++count.open;
					if (get("Level/InhabitedTime") > 0) ++count.lived;
				}
			} catch (e) {
				if (e instanceof Refused || e instanceof Cancelled) throw e;
				++count.bad;
				return console.warn("[worlds] damaged chunk " + path + ": " + e.message);
			}
			++count.chunks;
			await w.put(path, z);
		};
		for await (const f of s.files()) {
			let m;
			if (SKIP.test(f.path) || EXTERNAL.test(f.path) || f.path === "level.dat" || f.path === "level.dat_old") {
				step(f.size);
			} else if ((m = REGION.exec(f.path))) {
				const b = await f.get(), v = view(b), rx = +m[2], rz = +m[3], old = /(^|\/)region\/$/.test(m[1]);
				if (b.length >= 8192) {
					for (let i = 0; i < 1024; ++i) {
						if (io.stop) throw new Cancelled();
						const at = v.getUint32(i * 4), from = (at >>> 8) * 4096;
						if (!at) continue;
						const x = rx * 32 + (i & 31), z = rz * 32 + (i >> 5), path = m[1] + "c." + x + "." + z + ".dat";
						const len = from >= 8192 && from + 5 <= b.length ? v.getInt32(from) : 0;
						if (len < 1 || from + 4 + len > b.length) {
							++count.bad;
							console.warn("[worlds] damaged chunk " + path);
							continue;
						}
						let data = b.subarray(from + 5, from + 4 + len);
						if (b[from + 4] & 128) { // too large for the region file: in a file of its own
							const e = s.find && s.find(m[1] + "c." + x + "." + z + ".mcc");
							if (!e) { ++count.bad; continue; }
							data = await e.get();
						}
						await chunk(path, b[from + 4] & 127, data, old);
					}
				} else if (b.length) ++count.bad;
				step(f.size);
			} else if ((m = CHUNK.exec(f.path))) {
				await chunk(m[1] + "c." + +m[2] + "." + +m[3] + ".dat", 2, await f.get(), /(^|\/)region\/$/.test(m[1]));
				step(f.size);
			} else if ((m = OLD_CHUNK.exec(f.path)) && s.kind === "epk") {
				const n = k => parseInt([...m[2].substr(k, 6)].reverse().join(""), 16) - 1900000, d = +m[1]; // the lowest digit comes first
				await chunk((d ? "DIM" + d + "/" : "") + "region/c." + n(0) + "." + n(6) + ".dat", 1, await f.get(), true);
				step(f.size);
			} else if (s.kind === "epk" && s.level.dataVersion < 1444 && (m = OLD_PLAYER.exec(f.path))) { // by name there, in small letters for the inventory
				await w.put((m[1] === "player" ? "playerdata" : m[1]) + "/" + playerId(s.names[m[2].toLowerCase()] || m[2]) + "." + m[3], await f.get());
				step(f.size);
			} else {
				await w.put(f.path, await f.get());
				step(f.size);
			}
		}
		const old = s.levels["level.dat_old"];
		if (old && s.levels["level.dat"]) await w.put("level.dat_old", await renameLevel(old, name));
		await w.flush();
		// last of all: only with it the world is in the list
		await w.put("level.dat", await renameLevel(s.level, name));
		await w.flush();
	}

	/** Imports that a closed tab has cut off: folders without a level.dat. */
	function pending(change) {
		if (typeof localStorage === "undefined") return [];
		const key = io.cfg.lock + ".importing";
		let l = [];
		try { l = JSON.parse(localStorage.getItem(key)) || []; } catch (e) { }
		if (change) {
			l = change(l);
			try { l.length ? localStorage.setItem(key, JSON.stringify(l)) : localStorage.removeItem(key); } catch (e) { }
		}
		return l;
	}
	async function sweep() {
		const l = pending();
		if (!l.length || io.phase === "import") return;
		const db = await openDb(io.cfg.db);
		try {
			for (const folder of l) await lock(io.cfg.lock + folder, async () => {
				if (!(await ask(db.transaction(STORE).objectStore(STORE).count("saves/" + folder + "/level.dat")))) await remove(db, "saves/" + folder);
				pending(q => q.filter(f => f !== folder));
			});
		} finally {
			db.close();
		}
	}

	// ---- export. The parts go into Blobs, which the browser may keep on the disk.

	function zipFile(out) {
		const dir = [], now = new Date(), date = Math.max(0, now.getFullYear() - 1980) << 9 | now.getMonth() + 1 << 5 | now.getDate(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
		let at = 0, size = 0;
		const add = b => { out.push(new Blob([b])); at += b.length; };
		return {
			put(path, b) {
				const n = utf8(path), h = new Uint8Array(30 + n.length), v = view(h), e = new Uint8Array(46 + n.length), w = view(e), crc = crc32(b);
				if (at + b.length > 0xFFF00000 || dir.length >= 65534) refuse("This world is too large for a zip file. Export it as EPK.");
				v.setUint32(0, 0x04034b50, true);
				w.setUint32(0, 0x02014b50, true);
				w.setUint16(4, 20, true);
				for (const [d, o] of [[v, 4], [w, 6]]) {
					d.setUint16(o, 20, true);
					d.setUint16(o + 2, 0x800, true); // names are UTF-8
					d.setUint16(o + 6, time, true);
					d.setUint16(o + 8, date, true);
					d.setUint32(o + 10, crc, true);
					d.setUint32(o + 14, b.length, true);
					d.setUint32(o + 18, b.length, true);
					d.setUint16(o + 22, n.length, true);
				}
				w.setUint32(42, at, true);
				h.set(n, 30);
				e.set(n, 46);
				dir.push(e);
				size += e.length;
				add(h);
				add(b);
			},
			end() {
				const from = at, e = new Uint8Array(22), v = view(e);
				if (dir.length) add(concat(dir, size));
				v.setUint32(0, 0x06054b50, true);
				v.setUint16(8, dir.length, true);
				v.setUint16(10, dir.length, true);
				v.setUint32(12, size, true);
				v.setUint32(16, from, true);
				add(e);
			}
		};
	}
	function epkFile(out, name, owner, type, count) {
		const int = n => { const b = new Uint8Array(4); view(b).setUint32(0, n); return b; }, add = (...l) => out.push(new Blob(l));
		const short = s => { let b = utf8(s); while (b.length > 250) b = utf8(s = s.slice(0, -1)); return b; };
		const head = (key, value) => add(utf8("HEAD"), Uint8Array.of(key.length), utf8(key), int(value.length), value, utf8(">"));
		const file = short(name + ".epk"), day = new Date(), note = utf8("\n\n #  Eagler EPK v2.0 (c) " + day.getFullYear() + " " + owner + "\n #  export: on " + day.toLocaleString("en-US") + "\n\n #  world name: " + name + "\n\n").subarray(0, 60000);
		const ms = new Uint8Array(8);
		view(ms).setBigUint64(0, BigInt(day.getTime()));
		add(utf8("EAGPKG$$\x06ver2.0"), Uint8Array.of(file.length), file, Uint8Array.of(note.length >> 8, note.length & 255), note, ms, int(count + 3), utf8("0"));
		head("file-type", utf8(type));
		head("world-name", utf8(name));
		head("world-owner", utf8(owner));
		return {
			put(path, b) {
				const n = utf8(path);
				if (n.length > 255) refuse("A file name in this world is too long for an EPK file. Export it as zip.");
				add(utf8("FILE"), Uint8Array.of(n.length), n, int(b.length + 5), int(crc32(b)), b, utf8(":>"));
			},
			end() { add(utf8("END$:::YEE:>")); }
		};
	}
	/** The caller holds the world's lock and has stored everything. Returns { blob, file, notes }. */
	async function exportWorld(folder, kind, owner) {
		const c = io.cfg, db = await openDb(c.db), path = "saves/" + folder, notes = [], out = [];
		try {
			const keys = (await keysOf(db, path)).map(k => k.slice(path.length + 1)).filter(k => k !== "session.lock");
			if (!keys.includes("level.dat")) refuse("This world has no level.dat.");
			const load = async list => { const r = await read(db, list.map(k => path + "/" + k)); step(list.length); return r; };
			let level = null;
			try { level = await readLevel((await load(["level.dat"]))[0]); } catch (e) { if (!(e instanceof Refused)) refuse("The world's level.dat cannot be read."); throw e; }
			io.done = 0;
			io.total = keys.length;
			const name = level.name || folder, file = name.replace(/[\u0000-\u001f\\\/:*?"<>|]/g, "_").trim() || "World";
			if (kind === "epk") {
				const e = epkFile(out, name, owner || "UNKNOWN", "epk/world" + c.version.replace(/\./g, ""), keys.length);
				for (let i = 0; i < keys.length; i += 64) {
					const part = keys.slice(i, i + 64);
					(await load(part)).forEach((b, k) => e.put(part[k], b));
				}
				e.end();
			} else {
				const z = zipFile(out), regions = new Map(), root = file.replace(/^\.+$/, "World") + "/";
				let lost = 0, bad = 0;
				for (const k of keys) {
					const m = CHUNK.exec(k);
					if (!m) { z.put(root + k, (await load([k]))[0]); continue; }
					const r = m[1] + "r." + (+m[2] >> 5) + "." + (+m[3] >> 5) + ".mca";
					if (!regions.has(r)) regions.set(r, []);
					regions.get(r).push([k, (+m[2] & 31) + (+m[3] & 31) * 32, m[2] + "." + m[3], m[1]]);
				}
				const now = Math.floor(Date.now() / 1000);
				for (const [r, list] of regions) {
					const parts = [], head = new Uint8Array(8192), h = view(head);
					let sector = 2;
					for (let i = 0; i < list.length; i += 64) {
						const part = list.slice(i, i + 64), data = await load(part.map(q => q[0]));
						for (let k = 0; k < part.length; ++k) {
							let b = data[k], type = 2;
							let plain = null;
							try { nbt(plain = await inflate(b, "deflate", LIMIT.nbt), 2); } catch (e) { // goes into the file as it is, and the player is told
								plain = null;
								++bad;
								console.warn("[worlds] damaged chunk " + part[k][0] + ": " + e.message);
							}
							if (plain && b.length + 5 > 255 * 4096) b = await deflate(plain); // packed better
							if (b.length + 5 > 255 * 4096) {
								if (level.dataVersion < 2203) { ++lost; continue; } // files beside the region files exist from 1.15 on
								z.put(root + part[k][3] + "c." + part[k][2] + ".mcc", b);
								b = new Uint8Array(0);
								type = 130;
							}
							const n = Math.ceil((b.length + 5) / 4096), s = new Uint8Array(n * 4096);
							view(s).setUint32(0, b.length + 1);
							s[4] = type;
							s.set(b, 5);
							h.setUint32(part[k][1] * 4, sector << 8 | n);
							h.setUint32(4096 + part[k][1] * 4, now);
							sector += n;
							parts.push(s);
						}
					}
					z.put(root + r, concat([head, ...parts], sector * 4096));
				}
				z.end();
				if (bad) notes.push(bad === 1 ? "The zip file holds a damaged chunk. Minecraft will generate it anew." : "The zip file holds " + bad + " damaged chunks. Minecraft will generate them anew.");
				if (lost) notes.push(lost + " chunks are too large for a normal Minecraft world and are missing in the zip file. An EPK file holds them.");
			}
			const blob = new Blob(out, { type: "application/octet-stream" });
			return { blob, file: file + (kind === "epk" ? ".epk" : ".zip"), notes };
		} finally {
			db.close();
		}
	}
	/** The id of the player in level.dat, null: there is none, undefined: he is there, but without an id that can be read. */
	function ownerId(level) {
		const f = level.fields, b = level.plain, id = f["Data/Player/UUID"], most = f["Data/Player/UUIDMost"], least = f["Data/Player/UUIDLeast"];
		if (!f["Data/Player"]) return null;
		const o = id && id.type === 11 ? b.subarray(id.at + 4, id.end) : most && least && most.type === 4 && least.type === 4 ? concat([b.subarray(most.at, most.end), b.subarray(least.at, least.end)], 16) : [];
		return o.length !== 16 ? undefined : [...o].map((q, i) => (i === 4 || i === 6 || i === 8 || i === 10 ? "-" : "") + q.toString(16).padStart(2, "0")).join("");
	}
	/** Removes the files of all players but the owner: only playerdata/<id>.dat and .dat_old, in one step, so all or none. The caller holds the world's lock. */
	async function clearPlayers(folder, owner) {
		const db = await openDb(io.cfg.db), path = "saves/" + folder;
		try {
			const keys = (await keysOf(db, path)).map(k => k.slice(path.length + 1)), players = keys.filter(k => PLAYER.test(k)), keep = new Set([playerId(owner)]);
			let level = null;
			try { level = await readLevel((await read(db, [path + "/level.dat"]))[0]); } catch (e) { refuse("The world's level.dat cannot be read. Nothing was deleted."); }
			const id = ownerId(level);
			if (id) keep.add(id);
			else if (id === undefined || players.length && !players.some(k => keep.has(PLAYER.exec(k)[1]))) refuse("It is not certain which of the players in this world is you. Nothing was deleted.");
			const gone = players.filter(k => !keep.has(PLAYER.exec(k)[1]));
			if (gone.length) await change(db, s => gone.forEach(k => s.delete(path + "/" + k)));
			return new Set(gone.map(k => PLAYER.exec(k)[1])).size;
		} finally {
			db.close();
		}
	}
	function download(blob, name) {
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = name;
		a.style.display = "none";
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 600000);
	}

	// ---- for the screens: start something, then look at phase ("pick", "inspect", "ready", "import", "export", "done", "error", "idle")

	io.setup = function (db, lockName, version, dataVersion, oldest, oldestName) {
		io.cfg = { db, lock: lockName, version, dataVersion, oldest, oldestName };
		sweep().catch(e => console.warn("[worlds] sweep: " + e));
	};
	io.look = file => run("inspect", async () => {
		io.source = await inspect(file);
		io.name = io.source.level.name || file.name.replace(/\.[^.]*$/, "");
		io.text = io.source.level.version || "";
		return "ready";
	});
	io.pick = function (ext) {
		const i = document.createElement("input");
		++io.job;
		Object.assign(io, { phase: "pick", text: "", source: null });
		i.type = "file";
		i.accept = ext;
		i.style.display = "none";
		i.onchange = () => { i.remove(); i.files.length ? io.look(i.files[0]) : io.phase = "idle"; };
		i.oncancel = () => { i.remove(); if (io.phase === "pick") io.phase = "idle"; };
		document.body.appendChild(i);
		i.click();
	};
	io.take = name => run("import", async () => { const s = io.source; io.source = null; await importWorld(s, name); return "done"; });
	/** Some ports hold the lock while the edit screen is shown. */
	const locked = async (folder, action, end) => {
		await self.__eaglerWorldLockFree; // a lock just released is free a little later
		const r = self.__eaglerWorldLock ? await action() : await lock(io.cfg.lock + folder, action);
		if (r === false) refuse("This world is open in another tab. Save and quit there first. " + end);
		return r;
	};
	/** A copy of the world: written like an EPK file and read again with all its checks; then "ready", and take() as after a chosen file. */
	io.copy = (folder, owner) => run("export", async () => {
		const r = await locked(folder, () => exportWorld(folder, "epk", owner), "Nothing was copied.");
		if (io.stop) throw new Cancelled();
		io.source = await inspect(r.blob);
		io.name = io.source.level.name || folder;
		io.text = "";
		return "ready";
	});
	io.clear = (folder, owner) => run("clear", async () => {
		const n = await locked(folder, () => clearPlayers(folder, owner), "Nothing was deleted.");
		io.text = n === 0 ? "There was no data of other players." : "The data of " + n + (n === 1 ? " player was" : " players was") + " deleted.";
		return "done";
	});
	io.give = (folder, kind, owner) => run("export", async () => {
		const r = await locked(folder, () => exportWorld(folder, kind, owner), "Nothing was exported.");
		if (io.stop) throw new Cancelled();
		io.notes = r.notes.join("\n");
		io.text = r.file;
		io.total = r.blob.size;
		(io.sink || download)(r.blob, r.file);
		return "done";
	});
	io.cancel = function () { io.stop = true; if (io.phase !== "import" && io.phase !== "export" && io.phase !== "clear") { ++io.job; io.phase = "idle"; io.source = null; } };
	io.playerId = playerId;
	self.__eaglerWorldIO = io;
})();
if (typeof document !== "undefined") {
// Shared worlds ("LAN") for the ports from 1.13 on: relay servers, WebRTC and the way of guests' packets between the browsers and the server's
// worker. Relay protocol (version 1) and signalling are those of EaglercraftX 1.8 u53, so the same relays work. Page only; Java asks every
// frame (LanLink.java) and nothing here waits. One file for all versions.
//
// Between two browsers, on the data channel "lan": first one frame from the guest and one from the host with the Minecraft version, as in our
// ports up to 1.12.2 (LanVersion.java). Then messages in pieces: [1, bytes] more follows, [0, bytes] the last piece, [2, bytes] the last piece
// of a message that is deflated as a whole. A message is what the worker link carries: packets, each with its length in four bytes in front.
(function () {
	"use strict";
	const STORE = "eagler_relays_v1", PIECE = 0xFF00 - 1, HEAD = [0x7E, 0x45, 0x41, 0x47, 0x56]; // ~EAGV
	const MAX_GUESTS = 16, MAX_WAITING = 64 << 20; // bytes that wait for a slow guest
	const HOST_IN = { packet: 2 << 20, message: 4 << 20, second: 1 << 20, burst: 8 << 20 }, GUEST_IN = { packet: 8 << 20, message: 64 << 20, second: Infinity, burst: Infinity };
	const clean = s => String(s).replace(/[\x00-\x1f\x7f]/g, ""), now = () => performance.now(), version = () => window.__eaglerLanVersion || "";
	const FAIL = "Could not reach the relay";

	// ---- settings: one list for all versions of this site
	let set = null;
	function relayAddress(a) {
		a = clean(a).trim();
		if (!a) return null;
		if (!/^wss?:\/\//i.test(a)) if (a.includes("://")) return null; else a = (location.protocol === "https:" ? "wss://" : "ws://") + a;
		try { a = new URL(a); return a.hostname && !a.username && !a.password ? a.href : null; } catch (e) { return null; }
	}
	function presets() {
		const o = window.eaglercraftXOpts, l = o && Array.isArray(o.relays) ? o.relays : [];
		return l.map(r => ({ addr: r && relayAddress(r.addr || ""), comment: clean(r && r.comment || "").slice(0, 100), primary: !!(r && r.primary) })).filter(r => r.addr);
	}
	function onePrimary() { // the primary relay is always the first
		const l = set.relays, i = Math.max(0, l.findIndex(r => r.primary));
		if (l.length) l.unshift(l.splice(i, 1)[0]);
		l.forEach((r, n) => { r.primary = n === 0; });
	}
	function load() {
		if (set) return set;
		set = { relays: null, timeout: 4, hide: false };
		try {
			const s = JSON.parse(localStorage.getItem(STORE));
			if (s && Array.isArray(s.relays)) set.relays = s.relays.slice(0, 64).map(r => ({ addr: r && typeof r.addr === "string" && relayAddress(r.addr), comment: clean(r && r.comment || "").slice(0, 100), primary: !!(r && r.primary) })).filter(r => r.addr);
			if (s && s.timeout >= 1 && s.timeout <= 15) set.timeout = Math.floor(s.timeout);
			set.hide = !!(s && s.hide);
		} catch (e) { }
		if (!set.relays) set.relays = presets();
		onePrimary();
		return set;
	}
	function save() {
		try { localStorage.setItem(STORE, JSON.stringify({ relays: set.relays.map(r => ({ addr: r.addr, comment: r.comment, primary: r.primary })), timeout: set.timeout, hide: set.hide })); } catch (e) { console.warn("[lan] settings not saved: " + e); }
	}

	// ---- relay protocol
	function Out() { this.b = []; }
	Out.prototype = {
		u8(v) { this.b.push(v & 255); return this; },
		s8(s) { s = s.slice(0, 255); this.u8(s.length); for (let i = 0; i < s.length; ++i) this.u8(s.charCodeAt(i) > 255 ? 63 : s.charCodeAt(i)); return this; },
		s16(s) { if (s.length > 65535) throw new Error("text too long for the relay"); this.u8(s.length >> 8).u8(s.length); for (let i = 0; i < s.length; ++i) this.u8(s.charCodeAt(i)); return this; },
		end() { return new Uint8Array(this.b); }
	};
	function In(b) { this.b = b; this.p = 0; }
	In.prototype = {
		u8() { if (this.p >= this.b.length) throw new Error("cut packet"); return this.b[this.p++]; },
		u16() { return this.u8() << 8 | this.u8(); },
		s(n) { if (this.p + n > this.b.length) throw new Error("cut packet"); let s = ""; for (const e = this.p + n; this.p < e;) s += String.fromCharCode(this.b[this.p++]); return s; },
		s8() { return this.s(this.u8()); },
		s16() { return this.s(this.u16()); }
	};
	const ERRORS = ["internal error", "other protocol version", "invalid packet", "illegal operation", "bad length of the code", "incorrect code", "the world was closed", "unknown client"];
	function parse(data) {
		const r = new In(new Uint8Array(data)), t = r.u8(), m = { type: t };
		switch (t) {
			case 0x00: m.kind = r.u8(); m.version = r.u8(); m.code = clean(r.s8()); break;
			case 0x01: m.servers = []; for (let n = r.u16(); n > 0; --n) {
				const k = r.u8(), s = { urls: r.s16() }, u = r.s8(), p = r.s8();
				if (k === 0x54) { s.username = u; s.credential = p; } else if (k !== 0x53) throw new Error("unknown ICE server");
				if (/^(stun|turn)s?:/i.test(s.urls) && m.servers.length < 16) m.servers.push(s);
			} break;
			case 0x02: case 0x05: case 0x06: m.id = r.s8(); break;
			case 0x03: case 0x04: m.id = r.s8(); m.text = r.s16(); break;
			case 0x07: m.worlds = []; for (let n = r.u8(); n > 0; --n) m.worlds.push([clean(r.s8()), clean(r.s8())]); break;
			case 0x69: m.version = r.u8(); m.comment = clean(r.s8()); m.brand = clean(r.s8()); break;
			case 0x70: break; // certificate of u53's update service: not used
			case 0xFC: m.limited = true; break;
			case 0xFE: m.id = r.s8(); m.code = r.u8(); m.text = clean(r.s16()); break;
			case 0xFF: m.code = r.u8(); m.text = clean(r.s16()); break;
			default: throw new Error("unknown packet " + t);
		}
		return m;
	}
	/** Opens a relay and says hello. on(message) for all that comes, gone(why) once at the end, whoever ended it. */
	function relay(addr, kind, code, on, gone) {
		let ws, over = false, timer;
		const end = why => { if (over) return; over = true; clearTimeout(timer); try { ws && ws.close(); } catch (e) { } gone(why); };
		const r = { addr, send(o) { if (!over) try { ws.send(o.end()); } catch (e) { end(String(e.message || e)); } }, close() { end("closed"); }, settled() { clearTimeout(timer); }, get open() { return !over; } };
		try { ws = new WebSocket(addr); } catch (e) { setTimeout(() => end(FAIL + ": " + (e.message || e)), 0); return r; }
		ws.binaryType = "arraybuffer";
		timer = setTimeout(() => end("no answer from the relay"), load().timeout * 1000);
		ws.onopen = () => { r.at = now(); r.send(new Out().u8(0).u8(kind).u8(1).s8(code)); };
		ws.onmessage = e => {
			if (over || typeof e.data === "string") return;
			let m;
			try { m = parse(e.data); } catch (x) { return end("bad answer from the relay: " + x.message); }
			if (m.type === 0x70) return;
			if (m.limited) return end("the relay is busy, try again later");
			try { on(m, r); } catch (x) { console.error("[lan] " + (x && x.stack || x)); end(String(x && x.message || x)); }
		};
		ws.onclose = ws.onerror = () => end(r.at ? "the relay closed the connection" : FAIL);
		return r;
	}
	const relayError = m => "relay: " + (m.text || ERRORS[m.code] || "error " + m.code);

	// ---- the relay screen: pings
	const pings = new Map(); // addr -> { ms: -1 asking, 0 no connection, comment, problem }
	function ping() {
		for (const r of load().relays) {
			const old = pings.get(r.addr);
			if (old && old.ms < 0) continue;
			const p = { ms: -1, comment: "", problem: "" };
			pings.set(r.addr, p);
			relay(r.addr, 3, "", (m, s) => {
				if (m.type === 0x69) { p.ms = Math.max(1, Math.round(now() - s.at)); p.comment = m.comment; }
				else if (m.type === 0xFF) { p.ms = 1; p.problem = m.code !== 1 ? relayError(m) : /outdated client|client outdated/i.test(m.text) ? "Outdated Client!" : /outdated (server|relay)|(server|relay) outdated/i.test(m.text) ? "Outdated Relay!" : "Incompatible Relay!"; }
				s.close();
			}, () => { if (p.ms < 0) p.ms = 0; });
		}
	}
	/** Relays to try: the primary first, those that did not answer lately last. */
	function order(only) {
		const l = load().relays.filter(r => !only || r.addr === only), dead = r => { const p = pings.get(r.addr); return p && p.ms === 0 ? 1 : 0; };
		return (l.length || !only ? l : [{ addr: only }]).slice().sort((a, b) => dead(a) - dead(b)).map(r => r.addr);
	}

	// ---- the version in a world's name and at the start of a connection (LanVersion.java)
	function split(name) { const m = /^(.*) \[(\d+(?:\.\d+)+)\]$/.exec(name); return m && m[2].length <= 16 ? [m[1], m[2]] : [name, ""]; }
	const withVersion = name => { const t = " [" + version() + "]"; return name.slice(0, 252 - t.length) + t; };
	const other = v => "This world runs on " + (v ? "Minecraft " + v : "another Minecraft version") + ", this is Minecraft " + version() + ".";
	function versionFrame() { return new Uint8Array(HEAD.concat(Array.from(version(), c => c.charCodeAt(0)))); }
	/** undefined: not a version frame; "": one that cannot be read. */
	function readVersion(b) {
		if (b.length < HEAD.length || HEAD.some((v, i) => b[i] !== v)) return undefined;
		const s = String.fromCharCode.apply(null, b.subarray(HEAD.length, HEAD.length + 17));
		return /^[0-9A-Za-z._-]{1,16}$/.test(s) ? s : "";
	}

	// ---- one connection between two browsers, after the version frames
	async function through(kind, bytes, max) {
		const s = new kind("deflate-raw"), w = s.writable.getWriter(), r = s.readable.getReader(), parts = [];
		w.write(bytes).catch(() => { }); w.close().catch(() => { });
		let n = 0;
		for (let x; !(x = await r.read()).done;) { n += x.value.length; if (n > max) { r.cancel().catch(() => { }); throw new Error("message too large"); } parts.push(x.value); }
		return join(parts, n);
	}
	function join(parts, n) { const a = new Uint8Array(n); let p = 0; for (const x of parts) { a.set(x, p); p += x.length; } return a; }
	/** Whole packets only, none empty, none too large: the other side reads them without looking. */
	function whole(b, max) {
		let p = 0;
		while (p < b.length) {
			if (p + 4 > b.length) return false;
			const n = (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0;
			if (n < 1 || n > max || p + 4 + n > b.length) return false;
			p += 4 + n;
		}
		return true;
	}
	/** message(Uint8Array) for each message in order, gone(why) once. */
	function wire(pc, dc, limit, message, gone) {
		let over = false, last = false, coding = Promise.resolve(), decoding = Promise.resolve(), out = [], waiting = 0, pieces = [], size = 0, budget = limit.burst, at = now();
		const end = why => {
			if (over) return;
			over = true; out = []; pieces = [];
			try { dc.close(); } catch (e) { }
			setTimeout(() => { try { pc.close(); } catch (e) { } }, 100);
			gone(why);
		};
		const pump = () => {
			if (over) return;
			try {
				while (out.length && dc.bufferedAmount < 1 << 20) { const x = out.shift(); waiting -= x.length; dc.send(x); }
			} catch (e) { return end("could not send: " + (e.message || e)); }
			if (last && !out.length) dc.bufferedAmount === 0 ? setTimeout(() => end("closed"), 200) : setTimeout(pump, 20);
		};
		dc.bufferedAmountLowThreshold = 1 << 18;
		dc.onbufferedamountlow = pump;
		dc.onclose = () => { decoding = decoding.then(() => end("")); }; // what arrived before is read first: the reason of a kick
		dc.onerror = () => { };
		let lost;
		pc.onconnectionstatechange = () => {
			clearTimeout(lost);
			if (pc.connectionState === "failed" || pc.connectionState === "closed") decoding = decoding.then(() => end("The connection was lost"));
			else if (pc.connectionState === "disconnected") lost = setTimeout(() => end("The connection was lost"), 10000); // it often comes back
		};
		return {
			receive(b) {
				if (over || !b.length) return;
				if (limit.second !== Infinity) {
					const t = now(); budget = Math.min(limit.burst, budget + (t - at) / 1000 * limit.second) - b.length; at = t;
					if (budget < 0) return end("too much data");
				}
				size += b.length - 1;
				if (b[0] > 2 || size > limit.message || pieces.length > 4096) return end("bad data");
				pieces.push(b.subarray(1));
				if (b[0] === 1) return;
				const all = pieces.length === 1 ? pieces[0].slice() : join(pieces, size), packed = b[0] === 2;
				pieces = []; size = 0;
				decoding = decoding.then(async () => {
					if (over) return;
					const m = packed ? await through(DecompressionStream, all, limit.message) : all;
					if ((budget -= m.length - all.length) < 0) return end("too much data"); // small packed messages that become large
					if (over) return;
					if (!whole(m, limit.packet)) return end("bad data");
					if (m.length) message(m);
				}).catch(e => end("bad data: " + (e.message || e)));
			},
			send(b) {
				if (over || last) return;
				waiting += b.length;
				if (waiting > MAX_WAITING) return end("The connection is too slow");
				coding = coding.then(async () => {
					let d = b, kind = 0;
					if (b.length > 512) { const z = await through(CompressionStream, b, Infinity); if (z.length < b.length) { d = z; kind = 2; } }
					waiting -= b.length;
					for (let p = 0; p < d.length || p === 0; p += PIECE) {
						const x = d.subarray(p, p + PIECE), y = new Uint8Array(x.length + 1), more = p + PIECE < d.length;
						y[0] = more ? 1 : kind; y.set(x, 1); out.push(y); waiting += y.length;
					}
					pump();
				}).catch(e => end(String(e.message || e)));
			},
			/** After everything sent has left. */
			finish() { coding = coding.then(() => { if (!last) { last = true; pump(); setTimeout(() => end("closed"), 3000); } }); },
			end
		};
	}
	/** All own addresses at once, as the relay protocol wants them: when the browser has them, at the latest after some seconds. */
	function candidates(pc) {
		const l = [];
		return new Promise(done => {
			const end = () => { clearTimeout(t); done(JSON.stringify(l)); }, t = setTimeout(end, 4000);
			pc.addEventListener("icecandidate", e => { if (e.candidate && e.candidate.candidate) l.push({ sdpMLineIndex: e.candidate.sdpMLineIndex, candidate: e.candidate.candidate }); else if (!e.candidate) end(); });
		});
	}
	async function addCandidates(pc, text) {
		const l = JSON.parse(text);
		if (!Array.isArray(l) || l.length > 256) throw new Error("bad candidates");
		for (const c of l) try { await pc.addIceCandidate(new RTCIceCandidate({ sdpMLineIndex: c.sdpMLineIndex, candidate: String(c.candidate) })); } catch (e) { console.warn("[lan] candidate refused: " + e); }
	}
	function description(text, type) { const d = JSON.parse(text); if (!d || d.type !== type || typeof d.sdp !== "string") throw new Error("bad description"); return { type: d.type, sdp: d.sdp }; }

	// ---- host
	let worker = null, host = null, nextPipe = 2;
	const guests = new Map(); // pipe number -> wire
	const notices = [];
	function guest(h, id, servers) {
		const pc = new RTCPeerConnection({ iceServers: servers }), mine = candidates(pc), g = { id, pc }, w = worker;
		let link = null, pipe = 0, step = 0;
		const drop = why => { clearTimeout(timer); h.asking.delete(id); if (link) return link.end(why); try { pc.close(); } catch (e) { } };
		const timer = setTimeout(() => { if (!pipe) { console.warn("[lan] guest " + id + " did not get through"); drop("timeout"); } }, 20000);
		g.drop = drop;
		pc.ondatachannel = e => {
			const dc = e.channel;
			if (link || g.dc) return dc.close();
			g.dc = dc; dc.binaryType = "arraybuffer";
			dc.onmessage = ev => {
				if (!(ev.data instanceof ArrayBuffer)) return drop("bad data");
				const b = new Uint8Array(ev.data);
				if (pipe) return link.receive(b);
				if (link) return; // refused
				const v = readVersion(b);
				link = wire(pc, dc, HOST_IN, m => { if (worker === w && w) w.postMessage({ pipe: pipe, data: m.buffer }, [m.buffer]); }, why => {
					h.asking.delete(id);
					if (pipe && guests.delete(pipe) && worker === w && w) w.postMessage("close\n" + pipe);
				});
				try { dc.send(versionFrame()); } catch (x) { return drop("lost"); }
				if (v !== version() || worker !== w || !w || guests.size >= MAX_GUESTS) { setTimeout(() => drop("refused"), 2000); return; }
				clearTimeout(timer); h.asking.delete(id);
				pipe = nextPipe++;
				guests.set(pipe, link);
				w.postMessage("open\n" + pipe);
			};
		};
		g.message = async m => {
			try {
				if (m.type === 0x04 && step === 0) {
					step = 1;
					await pc.setRemoteDescription(description(m.text, "offer"));
					await pc.setLocalDescription(await pc.createAnswer());
					h.relay.send(new Out().u8(4).s8(id).s16(JSON.stringify(pc.localDescription)));
					step = 2;
				} else if (m.type === 0x03 && (step === 1 || step === 2)) {
					step = 3;
					await addCandidates(pc, m.text);
					h.relay.send(new Out().u8(3).s8(id).s16(await mine));
				} else if (m.type === 0x06 && !pipe) drop("failed");
			} catch (e) { console.warn("[lan] guest " + id + ": " + e); drop("bad data"); }
		};
		return g;
	}
	function unshare(kick) {
		const h = host; host = null;
		if (h) { h.over = true; if (h.relay) h.relay.close(); h.asking.forEach(g => g.drop("closed")); }
		if (kick) Array.from(guests.values()).forEach(w => w.finish());
	}
	function share(name, hidden) {
		unshare(false);
		const h = host = { state: "connecting", text: "", over: false, relay: null, asking: new Map(), code: "" }, list = order();
		const next = () => {
			if (h.over) return;
			const addr = list.shift();
			if (!addr) { h.state = "failed"; h.over = true; return; }
			h.text = "Connecting: " + addr;
			let servers = null, hello = false;
			h.relay = relay(addr, 1, withVersion(clean(name)) + (hidden ? ";1" : ";0"), (m, r) => {
				if (m.type === 0x00 && !hello) { hello = true; h.code = m.code; }
				else if (m.type === 0x01 && hello && !servers) { servers = m.servers; r.settled(); h.state = "open"; h.text = ""; }
				else if (m.type === 0x02 && servers) {
					if (!/^[A-Za-z0-9_-]{1,64}$/.test(m.id) || h.asking.has(m.id) || h.asking.size >= MAX_GUESTS) console.warn("[lan] guest refused");
					else h.asking.set(m.id, guest(h, m.id, servers));
				} else if ((m.type === 0x03 || m.type === 0x04 || m.type === 0x06) && h.asking.has(m.id)) h.asking.get(m.id).message(m);
				else if (m.type === 0xFF) { console.warn("[lan] " + relayError(m)); if (!servers) r.close(); }
			}, why => {
				if (h.over) return;
				console.warn("[lan] " + addr + ": " + why);
				if (!servers) return next();
				h.over = true; h.state = "lost"; notices.push("lost");
				if (host === h) host = null;
			});
		};
		next();
	}

	// ---- guest
	let guestOf = null;
	function leave() { const g = guestOf; guestOf = null; if (g) g.stop("closed"); }
	function joinWorld(code, only) {
		leave();
		const g = guestOf = { state: "connecting", text: "", kind: "", inbox: [], link: null }, list = order(only);
		let current = null, pc = null, over = false, timer;
		const fail = (kind, text) => { if (over || g.state === "open") return; over = true; clearTimeout(timer); g.state = "failed"; g.kind = kind; g.text = clean(text); if (current) current.close(); if (pc) try { pc.close(); } catch (e) { } };
		g.stop = () => { if (g.link) { over = true; if (current) current.close(); g.link.finish(); } else fail("closed", ""); };
		const next = () => {
			if (over) return;
			const addr = list.shift();
			if (!addr) return fail("notfound", "");
			g.text = "Connecting: " + addr;
			let step = 0, mine, id = "";
			// The direct way can stand before the host's addresses have come over the relay; it takes the success only after them
			const w = { up: false, got: false, done: false, tell() { if (this.up && this.got) { r0.send(new Out().u8(5).s8(g.peer || "")); if (this.done) r0.close(); } }, end() { r0.close(); } }; let r0;
			current = relay(addr, 2, code, async (m, r) => {
				try {
					if (m.type === 0xFF) { console.warn("[lan] " + relayError(m)); return step < 2 ? r.close() : fail("error", relayError(m)); }
					if (m.type === 0xFE && m.code === 0) return; // "Successful connection": the relay has done its part
					if (m.type === 0xFE) return step < 2 ? r.close() : fail("error", m.text || "The world does not answer");
					if (m.type === 0x00 && step === 0) step = 1;
					else if (m.type === 0x01 && step === 1) {
						step = 2; r.settled();
						timer = setTimeout(() => fail("error", ""), 30000);
						pc = new RTCPeerConnection({ iceServers: m.servers });
						mine = candidates(pc);
						r0 = r; channel(pc, w);
						await pc.setLocalDescription(await pc.createOffer());
						r.send(new Out().u8(4).s8("").s16(JSON.stringify(pc.localDescription)));
						step = 3;
					} else if (m.type === 0x04 && step === 3) {
						step = 4; id = m.id;
						await pc.setRemoteDescription(description(m.text, "answer"));
						r.send(new Out().u8(3).s8("").s16(await mine));
						step = 5;
					} else if (m.type === 0x03 && (step === 4 || step === 5)) { g.peer = m.id || id; await addCandidates(pc, m.text); w.got = true; w.tell(); }
				} catch (e) { console.warn("[lan] " + (e && e.stack || e)); fail("error", String(e && e.message || e)); }
			}, why => {
				if (over || g.state === "open") return;
				console.warn("[lan] " + addr + ": " + why);
				step < 2 ? next() : pc && pc.connectionState === "connected" ? 0 : fail("error", why);
			});
		};
		const channel = (pc, w) => {
			const dc = pc.createDataChannel("lan");
			dc.binaryType = "arraybuffer";
			dc.onopen = () => { w.up = true; w.tell(); try { dc.send(versionFrame()); } catch (e) { fail("error", ""); } };
			dc.onclose = () => fail("error", "");
			dc.onmessage = ev => {
				if (over && !g.link || !(ev.data instanceof ArrayBuffer)) return;
				const b = new Uint8Array(ev.data);
				if (g.link) return g.link.receive(b);
				const v = readVersion(b);
				if (v !== version()) return fail("version", other(v));
				g.link = wire(pc, dc, GUEST_IN, m => g.inbox.push(m.buffer), why => { g.closed = why || "closed"; });
				g.state = "open"; clearTimeout(timer);
				w.done = true; if (w.got) w.end();
			};
		};
		next();
	}

	// ---- the world list
	const lists = new Map(); // relay -> [[name, code]]
	let asked = 0, rounds = 0, changed = true;
	const asking = new Set(), dead = new Set();
	function scan(force) {
		if (force) { dead.clear(); rounds = 0; asked = 0; changed = true; }
		if (!supported() || asked && (now() - asked < 20000 || rounds >= 10)) return;
		asked = now(); ++rounds;
		const l = load().relays.map(r => r.addr);
		for (const k of Array.from(lists.keys())) if (!l.includes(k)) { lists.delete(k); changed = true; }
		for (const a of l) {
			if (asking.has(a) || dead.has(a)) continue;
			asking.add(a);
			let ok = false;
			relay(a, 4, "", (m, s) => { if (m.type === 0x07) { ok = true; if (JSON.stringify(lists.get(a) || []) !== JSON.stringify(m.worlds)) { lists.set(a, m.worlds); changed = true; } } s.close(); }, () => {
				asking.delete(a);
				if (!ok) { dead.add(a); if (lists.delete(a)) changed = true; }
			});
		}
	}
	const supported = () => typeof RTCPeerConnection !== "undefined" && typeof CompressionStream !== "undefined";
	const table = rows => rows.map(r => r.map(clean).join("\n")).join("\f");

	window.__eaglerLan = {
		// loader.js: the worker of the integrated server; null: it is gone
		server(w) { if (worker && worker !== w) { unshare(true); guests.clear(); } worker = w; },
		/** What the worker sends for a guest; false: not mine. */
		packets(pipe, data) { if (pipe < 2) return false; const g = guests.get(pipe); if (g) g.send(new Uint8Array(data)); return true; },
		text(s) {
			if (!s.startsWith("close\n")) return false;
			const n = +s.slice(6), g = guests.get(n);
			if (n < 2) return false;
			if (g) { guests.delete(n); g.finish(); }
			return true;
		},
		supported,
		relays() { const l = load().relays; return table(l.map(r => { const p = pings.get(r.addr) || { ms: 0, comment: "", problem: "" }; return [r.addr, p.comment || r.comment, String(p.ms), p.problem]; })); },
		/** The whole list as a text, and back: address, comment, "1" for the primary one. For the profile's backup. */
		relayTable() { return table(load().relays.map(r => [r.addr, r.comment, r.primary ? "1" : ""])); },
		setRelays(t) {
			const l = [];
			for (const s of t.split("\f").slice(0, 64)) { const r = s.split("\n"), a = relayAddress(r[0]); if (a && !l.some(x => x.addr === a)) l.push({ addr: a, comment: clean(r[1] || "").slice(0, 100), primary: r[2] === "1" }); }
			if (!l.length) return false;
			load().relays = l; onePrimary(); save(); return true;
		},
		addRelay(addr, comment, primary) {
			const a = relayAddress(addr), l = load().relays;
			if (!a) return "This is not a relay address. It looks like wss://relay.example.com/";
			if (l.some(r => r.addr === a)) return "This relay is in the list already.";
			if (l.length >= 64) return "The list is full.";
			l.splice(l.length ? 1 : 0, 0, { addr: a, comment: clean(comment).slice(0, 100), primary: false });
			if (primary) { l.forEach(r => { r.primary = r.addr === a; }); }
			onePrimary(); save(); ping(); return "";
		},
		removeRelay(i) { load().relays.splice(i, 1); onePrimary(); save(); },
		primaryRelay(i) { load().relays.forEach((r, n) => { r.primary = n === i; }); onePrimary(); save(); },
		defaultRelays() { const l = load().relays; for (const r of presets()) if (!l.some(x => x.addr === r.addr)) l.push(Object.assign(r, { primary: false })); onePrimary(); save(); ping(); },
		ping,
		timeout(v) { if (v > 0) { load().timeout = Math.min(15, v); save(); } return load().timeout; },
		hideCode(v) { if (v >= 0) { load().hide = v > 0; save(); } return load().hide; },
		share, unshare,
		/** "", or state, text, relay, code */
		shared() { return host ? [host.state, host.text, host.relay ? host.relay.addr : "", host.code].map(clean).join("\n") : ""; },
		hosting() { return !!(host && host.state === "open") || guests.size > 0; },
		guests() { return guests.size; },
		notice() { return notices.shift() || ""; },
		join: joinWorld, leave,
		/** state, kind of failure, text */
		joining() { return guestOf ? [guestOf.state, guestOf.kind, guestOf.text].join("\n") : "failed\nclosed\n"; },
		send(data) { if (guestOf && guestOf.link) guestOf.link.send(new Uint8Array(data)); },
		receive() { return guestOf && guestOf.inbox.length ? guestOf.inbox.shift() : null; },
		/** Null while it is open; else why it ended, to be asked when nothing is left to receive. */
		ended() { return !guestOf ? "closed" : guestOf.closed && !guestOf.inbox.length ? guestOf.closed : null; },
		scan,
		/** Null if nothing has changed since the last call. */
		worlds() {
			if (!changed) return null;
			changed = false;
			const rows = [];
			lists.forEach((l, a) => { for (const [n, code] of l) { const [name, v] = split(n); rows.push([name, code, a, v, v && v !== version() ? other(v) : ""]); } });
			return table(rows);
		}
	};
})();
}
// Start script of the 1.13+ WASM-GC ports; package.py puts the TeaVM runtime, the audio store and its index in front of it as classes.js.
// The page only sets window.eaglercraftXOpts and calls main(). The same file is the script of the Web Worker that runs the integrated server.
(function () {
	"use strict";
	var VERSION = "1.15.2", BUILD = "21670614983e0bd8";
	// the JavaScript build has the game in game.js instead of classes.wasm; page and worker run it from the same downloaded copy
	var JS = false, game = null;
	if (typeof document === "undefined") return worker();
	var base = document.currentScript ? document.currentScript.src : location.href, module = null;
	window.__log = window.__log || [];
	window.__eaglerBuildId = BUILD;
	window.__eaglerLanVersion = VERSION;
	window.__eaglerBoot = window.__eaglerBoot || function (pct, text) { console.log("[boot] " + pct + "% " + text); };
	function url(n) { return new URL(n + "?v=" + BUILD, base).href; }
	async function code() {
		var r = await fetch(url("game.js"));
		if (!r.ok) throw new Error("game.js: HTTP " + r.status);
		return new Blob([await r.arrayBuffer()], { type: "text/javascript" });
	}
	window.main = async function () {
		var o = window.eaglercraftXOpts = Object.assign({ localStorageNamespace: "_eaglercraftX_" + VERSION.replace(/\./g, "_"), worldsDB: "worlds", resourcePacksDB: "resourcePacks",
			localesURI: "lang/", disableBlobURLs: true }, window.eaglercraftXOpts);
		o.enableEPKVersionCheck = false;
		if (!Array.isArray(o.assetsURI)) o.assetsURI = ["../assets/assets.epk", "../assets/sounds.epk", "../assets/music.epk"].map(function (n) { return { url: url(n), path: "" }; });
		try {
			if (JS) {
				module = URL.createObjectURL(await code());
				await new Promise(function (done, failed) {
					var s = document.createElement("script"), own = window.main;
					s.src = module;
					s.onload = function () { game = window.main; window.main = own; done(); };
					s.onerror = function () { failed(new Error("game.js could not be read")); };
					document.head.appendChild(s);
				});
				game([]);
				return;
			}
			var tv = await TeaVM.wasmGC.load(url("classes.wasm"), { stackDeobfuscator: { enabled: false } });
			module = tv.module;
			tv.exports.main([]);
		} catch (e) {
			console.error("[loader] " + (e && e.stack || e));
			var d = document.createElement("pre");
			d.style.cssText = "position:absolute;inset:0;margin:0;padding:20px;color:#fff;background:#400;white-space:pre-wrap;z-index:9";
			d.textContent = "The game could not start." + (JS ? "" : " It needs a browser with WebAssembly GC (Chrome 119, Firefox 120, Safari 18.2 or later).") + "\n\n" + (e && e.stack || e);
			(document.getElementById(o.container) || document.body).appendChild(d);
		}
	};
	// the integrated server runs in a worker only: a worker that does not start is an error, not a reason to run the server here
	window.__eaglerStartServer = function (packets, text) {
		var w;
		function error(e) { text("error\nThe Web Worker of the integrated server failed: " + e); }
		try {
			w = new Worker(url("classes.js"), { name: "IntegratedServer" });
		} catch (e) {
			setTimeout(function () { error(e); }, 0);
			return { postMessage: function () { }, terminate: function () { } };
		}
		// pipes from 2 on are guests of a shared world (lan.js)
		var lan = window.__eaglerLan, end = w.terminate.bind(w);
		w.onmessage = function (e) {
			if (typeof e.data === "string") { lan.text(e.data) || text(e.data); } else { lan.packets(e.data.pipe, e.data.data) || packets(e.data.pipe, e.data.data); }
		};
		w.terminate = function () { lan.server(null); end(); };
		lan.server(w);
		w.onmessageerror = function () { error("unreadable message"); };
		w.onerror = function (e) { error((e.message || "could not load its script") + (e.error && e.error.stack ? "\n" + e.error.stack : "")); };
		var o = window.eaglercraftXOpts;
		w.postMessage({ module: module, data: url("../assets/data.epk"), opts: { container: o.container, localStorageNamespace: o.localStorageNamespace, worldsDB: o.worldsDB, resourcePacksDB: o.resourcePacksDB, enableEPKVersionCheck: false } });
		return w;
	};
	function worker() {
		var early = [], packets = null, text = null;
		self.__log = [];
		self.__eaglerBuildId = BUILD;
		function deliver(m) { typeof m === "string" ? text(m) : packets(m.pipe, m.data); }
		self.__eaglerConnect = function (p, t) {
			packets = p;
			text = t;
			early.forEach(deliver);
			early = null;
			return self;
		};
		self.onmessage = async function (e) {
			self.onmessage = function (e) { early ? early.push(e.data) : deliver(e.data); };
			self.eaglercraftXOpts = e.data.opts;
			self.__eaglerDataFile = e.data.data;
			if (JS) {
				try {
					importScripts(e.data.module);
					self.main(["_worker_process_"]);
				} catch (x) {
					self.postMessage("error\n" + (x && x.stack || x));
				}
				return;
			}
			var compile = WebAssembly.compile;
			WebAssembly.compile = function (m, o) { return m instanceof WebAssembly.Module ? Promise.resolve(m) : compile.call(WebAssembly, m, o); };
			try {
				var tv = await TeaVM.wasmGC.load(e.data.module, { stackDeobfuscator: { enabled: false } });
				tv.exports.main(["_worker_process_"]);
			} catch (x) {
				self.postMessage("error\n" + (x && x.stack || x));
			}
		};
	}
})();
