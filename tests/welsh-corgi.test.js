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
        fs.readFileSync(require.resolve(`../${file}`), "utf8") +
            `\nglobal.${className} = ${className};`
    );
}

const dataDirectory = path.join(__dirname, "..", "data");
const patternFile = fs.readdirSync(dataDirectory).find(file =>
    file.endsWith(".json") &&
    fs.readFileSync(path.join(dataDirectory, file), "utf8")
        .includes("@mount R17")
);
assert.ok(patternFile, "Expected the Welsh Corgi project pattern");

const pattern = JSON.parse(
    fs.readFileSync(path.join(dataDirectory, patternFile), "utf8")
);
const project = new AmiParser().parse(
    new AmiTokenizer().tokenize(pattern.content)
);
assert.deepEqual(
    project.projectParts.map(part => part.part),
    ["head", "ear", "body", "leg", "tail"]
);

const parts = project.projectParts.map(partDocument => {
    const graph = new StitchGraphBuilder().build(partDocument);
    new StitchGeometryBuilder().build(graph);
    new TopologyMeshBuilder().build(graph);
    new StitchStuffingInflator().build(graph);
    return graph;
});
const findPart = name => parts.find(part => part.part === name);
const head = findPart("head");
const ear = findPart("ear");
const body = findPart("body");
const leg = findPart("leg");
const tail = findPart("tail");
const roundCount = (graph, roundNumber) =>
    graph.rounds.find(round => round.round === roundNumber).stitchIds.length;
const crochetRoundCount = graph =>
    graph.rounds.filter(round => round.round > 0).length;

assert.equal(head.attachments.filter(item => item.id.startsWith("ear:")).length, 2);
assert.equal(roundCount(head, 12), 9);
assert.equal(crochetRoundCount(body), 17);
assert.equal(roundCount(body, 4), 24);
assert.equal(roundCount(body, 10), 24);
assert.equal(roundCount(body, 17), 9);
assert.equal(crochetRoundCount(leg), 3);
assert.equal(roundCount(leg, 3), 12);
assert.equal(body.attachments.filter(item => item.id.startsWith("leg:")).length, 4);
assert.ok(body.attachments.some(item => item.id === "tail"));

const tree = new AssemblyTreeBuilder().build(parts);
const headNode = tree;
const bodyNode = headNode.children.find(child => child.part === "body");
assert.ok(bodyNode);
assert.equal(
    bodyNode.children.filter(child => child.part === "leg").length,
    4
);
assert.equal(
    bodyNode.children.filter(child => child.part === "tail").length,
    1
);

const assembled = new Assembler().assemble(tree, parts);
assert.equal(
    assembled.stitches.length,
    head.stitches.length +
        ear.stitches.length * 2 +
        body.stitches.length +
        leg.stitches.length * 4 +
        tail.stitches.length
);
assert.equal(
    assembled.triangles.length,
    head.triangles.length +
        ear.triangles.length * 2 +
        body.triangles.length +
        leg.triangles.length * 4 +
        tail.triangles.length
);

const indexedPatterns = JSON.parse(
    fs.readFileSync(
        path.join(__dirname, "..", "index", "index.json"),
        "utf8"
    )
);
assert.ok(indexedPatterns.includes(patternFile));

console.log("Welsh Corgi pattern tests passed");
