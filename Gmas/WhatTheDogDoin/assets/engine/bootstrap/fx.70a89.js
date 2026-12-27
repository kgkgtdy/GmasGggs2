(function() {
    const decorator = {
        class:    cc._decorator.ccclass,
        property: cc._decorator.property,
    };

    class Component extends cc.Component {
        constructor(...args) {
            super(...args);

            lo.each(Reflect.ownKeys(Reflect.getPrototypeOf(this)), key => {
                if (lo.startsWith(key, "xf:")) {
                    this[key] = null;
                }
            });

            const type = Reflect.getPrototypeOf(this);
            const path = Reflect.getMetadata("xf:engine:view", type);
            if (path != null) {
                fx.game.bridge.component.initialize(this, path);
            }
        }

        dispose() {
            fx.game.bridge.component.dispose(this);
        }

        onLoad() {
            fx.game.bridge.component.onLoad(this);
        }

        start() {
            fx.game.bridge.component.start(this);
        }

        onEnable() {
            fx.game.bridge.component.onEnable(this);
        }

        onDisable() {
            fx.game.bridge.component.onDisable(this);
        }
    }

    const defineType = function(info) {
        if (lo.isArray(info.type)) {
            return defineType(lo.head(info.type));
        }
        if (lo.isPlainObject(info.type)) {
            const type = class {};
            lo.each(info.type, (data, name) => {
                defineProperty(type.prototype, name, data);
            });
            Reflect.apply(decorator.class(info.data.class), null, [ type ]);
            return type;
        }
        return info.type;
    };

    const defineMethod = function(prototype, name) {
        prototype[name] = function(...args) {
            return fx.game.bridge.component.call(this, name, args);
        };
    };

    const defineProperty = function(prototype, name, info) {
        let display = name;
        if (lo.startsWith(name, "xf:")) {
            display = lo.lowerFirst(name.substring(9));
        }
        if (lo.startsWith(name, "xf@")) {
            display = lo.lowerFirst(name.substring(2));
        }

        let value = null;
        if (info.value != null) {
            value = info.value;
        }
        if (lo.isArray(info.type)) {
            value = [];
        }

        const desc = {
            configurable: true,
            enumerable:   true,
            writable:     true,
            value:        value,
        };
        Reflect.apply(decorator.property({
            type:        defineType(info),
            displayName: display,
            multiline:   lo.get(info.data, "multiline") ?? false,
        }), null, [ prototype, name, desc, ]);
        Reflect.defineProperty(prototype, name, desc);
    };

    const fx = globalThis.fx = {};

    fx.game = cc.game;

    fx.Component = Component;

    fx.class = function(name, path) {
        return (constructor) => {
            if (path != null) {
                const prototype = constructor.prototype;
                const metadata  = cc.game.bridge.metadata(path);

                metadata.proxy = constructor;

                for (const name of metadata.action) {
                    defineMethod(prototype, name);
                }
                for (const each of metadata.select) {
                    defineProperty(prototype, each.path, each.info);
                }
                for (const each of metadata.property) {
                    defineProperty(prototype, each.path, each.info);
                }
                Reflect.defineMetadata("xf:engine:view", path, prototype);
            }

            Reflect.apply(decorator.class(name), null, [ constructor ]);
        };
    };
})();
