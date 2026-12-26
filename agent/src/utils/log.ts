// stderr, since the output of a script the service runs may be read by another program
export function log(message: string): void {
  process.stderr.write(`ritele-agent: ${message}\n`);
}
