"use strict";

// Parsed by every Node in the container, however old, so only syntax all of them accept may appear here.
var version = process.versions.node.split(".").map(Number);
var supported = version[0] > 20 || (version[0] === 20 && version[1] >= 6) || (version[0] === 18 && version[1] >= 19);

if (supported) {
  try {
    require("./dist/index.js");
  } catch (error) {
    process.stderr.write("ritele-agent: not started, " + (error && error.message) + "\n");
  }
} else {
  process.stderr.write("ritele-agent: not started, Node " + process.versions.node + " is older than 18.19 or 20.6\n");
}
