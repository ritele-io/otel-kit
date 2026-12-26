import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { IAppPackage } from "../agent.types";

// a build often leaves dist/package.json holding only a module type, so the walk goes on to one naming dependencies
export function findAppPackage(entry: string): IAppPackage | undefined {
  let directory = dirname(existsSync(entry) ? realpathSync(entry) : entry);

  for (;;) {
    const path = join(directory, "package.json");

    if (existsSync(path)) {
      const { name, dependencies } = JSON.parse(readFileSync(path, "utf8"));

      if (dependencies) {
        return { path, name, dependencies };
      }
    }

    const parent = dirname(directory);

    if (parent === directory) {
      return undefined;
    }

    directory = parent;
  }
}

export function installedVersion(app: IAppPackage, dependency: string): string | undefined {
  try {
    return createRequire(app.path)(`${dependency}/package.json`).version;
  } catch {
    return undefined;
  }
}
