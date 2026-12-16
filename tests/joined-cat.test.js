const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

global.window = global;
global.THREE = require("../three.min.js");

for (const file of [
    "AmiTokenizer.js",
    "AmiParser.js",
    "StitchGraphBuilder.js",
    "StitchGeometryBuilder.js",
    "StitchStuffingInflator.js",
    "AssemblyTreeBuilder.js",
    "Assembler.js",
    "AssemblyBuilder.js",
    "RotationHelper.js",
    "PartMountInfoBuilder.js"
]) {
    require(`../${file}`);
}

for (const file of [
    "TopologyMeshBuilder.js",
    "AttachmentNormalBuilder.js"
]) {
    const className = file.replace(".js", "");
    vm.runInThisContext(
        fs.readFileSync(path.join(__dirname, "..", file), "utf8") +
        `\nglobal.${className} = ${className};`
    );
}

const dataDirectory = path.join(__dirname, "..", "data");
const dataFiles = fs.readdirSync(dataDirectory);
const readData = name =>
    JSON.parse(
        fs.readFileSync(path.join(dataDirectory, name), "utf8")
    );
const rootFile = dataFiles.find(name => {
    if (!name.endsWith(".json")) {
        return false;
    }

    const content = readData(name).content;
    return (
        typeof content === "string" &&
        content.startsWith("head-oval-joined\n") &&
        content.split("\n").length === 5
    );
});
assert.ok(rootFile);

const indexedFiles = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "index", "index.json"), "utf8")
);
assert.ok(indexedFiles.includes(rootFile));

const tokenizer = new AmiTokenizer();
const parser = new AmiParser();
const rootDocument = parser.parse(
    tokenizer.tokenize(readData(rootFile).content)
);
assert.equal(rootDocument.rounds.length, 0);

const graphs = [];
for (const partName of [rootDocument.part, ...rootDocument.parts]) {
    const document = parser.parse(
        tokenizer.tokenize(readData(`${partName}.json`).content)
    );
    const graph = new StitchGraphBuilder().build(document);
    new StitchGeometryBuilder().build(graph);
    const mesh = new TopologyMeshBuilder().build(graph);

    if (mesh.triangles.length > 0) {
        new StitchStuffingInflator().build(mesh);
    }

    graphs.push(mesh);
}

const tree = new AssemblyTreeBuilder().build(graphs);
const bodyNode = tree.children.find(node => node.part === "body-joined");
assert.ok(bodyNode);
assert.equal(
    bodyNode.children.filter(child => child.part === "leg").length,
    2
);

const assembled = new Assembler().assemble(tree, graphs);
assert.equal(assembled.stitches.length, 703);
assert.ok(assembled.triangles.length > 0);
const joinedRoundIds = new Set(
    assembled.stitches
        .filter(stitch => stitch.type === "JLEG")
        .map(stitch => stitch.id)
);
const foundationAnchorIds = new Set(
    assembled.stitches
        .filter(stitch => stitch.joinFoundationAnchor)
        .map(stitch => stitch.id)
);
assert.equal(joinedRoundIds.size, 30);
assert.equal(
    assembled.triangles.filter(
        triangle =>
            triangle.some(id => joinedRoundIds.has(id)) &&
            triangle.some(id => foundationAnchorIds.has(id))
    ).length,
    60
);

console.log("Joined cat assembly test passed");
