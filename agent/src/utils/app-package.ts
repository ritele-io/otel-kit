import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { IAppPackage } from "../agent.types";

// a build often leaves dist/package.json holding only a module type, so the walk goes on to one naming dependencies
export function findAppPackage(entry: string): IAppPackage | undefined {
  const file = existsSync(entry) ? realpathSync(entry) : entry;
  // a launcher such as next or pm2 has a package of its own; the service is where it was launched
  let directory = file.includes(`${sep}node_modules${sep}`) ? process.cwd() : dirname(file);

  for (;;) {
    const path = join(directory, "package.json");

    if (existsSync(path)) {
      const { version, dependencies } = JSON.parse(readFileSync(path, "utf8"));

      if (dependencies) {
        return { path, version, dependencies };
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
