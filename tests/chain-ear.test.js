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
        .includes("@mount start")
);
assert.ok(patternFile, "Expected the dog project with a start-mounted ear");

const pattern = JSON.parse(
    fs.readFileSync(path.join(dataDirectory, patternFile), "utf8")
);
const project = new AmiParser().parse(
    new AmiTokenizer().tokenize(pattern.content)
);
const earProjectParts = project.projectParts.filter(part =>
    ["head", "ear"].includes(part.part)
);
assert.deepEqual(
    earProjectParts.map(part => part.part),
    ["head", "ear"]
);

function buildPart(document) {
    const graph = new StitchGraphBuilder().build(document);
    new StitchGeometryBuilder().build(graph);
    new TopologyMeshBuilder().build(graph);
    const initialPositions = new Map(
        graph.vertices.map(vertex => [
            vertex.id,
            { x: vertex.x, y: vertex.y, z: vertex.z }
        ])
    );
    new StitchStuffingInflator().build(graph);
    return { graph, initialPositions };
}

const parts = earProjectParts.map(buildPart);
const head = parts.find(part => part.graph.part === "head").graph;
const earResult = parts.find(part => part.graph.part === "ear");
const ear = earResult.graph;
const earRound = ear.rounds.find(round => round.round === 1);
const earStitches = new Map(
    ear.stitches.map(stitch => [stitch.id, stitch])
);

assert.equal(ear.mount.anchor, "start");
assert.equal(ear.isChainPanel, true);
assert.equal(ear.openSurface, true);
assert.equal(earRound.stitchIds.length, 17);
assert.equal(
    earRound.stitchIds.filter(id => earStitches.get(id).type === "SC").length,
    4
);
assert.equal(
    earRound.stitchIds.filter(id => earStitches.get(id).type === "HDC").length,
    4
);
assert.equal(
    earRound.stitchIds.filter(id => earStitches.get(id).type === "DC").length,
    9
);

const startStitchId = earRound.stitchIds[0];
const startStitch = earStitches.get(startStitchId);
const mountInfo = new PartMountInfoBuilder().build(ear);
assert.deepEqual(mountInfo.mountCenter, {
    x: startStitch.x,
    y: startStitch.y,
    z: startStitch.z
});
assert.ok(
    Math.abs(
        Math.hypot(
            mountInfo.axis.x,
            mountInfo.axis.y,
            mountInfo.axis.z
        ) - 1
    ) < 0.000001
);
assert.ok(
    Math.abs(
        Math.hypot(
            mountInfo.upAxis.x,
            mountInfo.upAxis.y,
            mountInfo.upAxis.z
        ) - 1
    ) < 0.000001
);

const frameGraph = {
    stitches: [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 }
    ],
    vertices: []
};
new RotationHelper().rotateGraphByFrames(
    frameGraph,
    { x: 0, y: 0, z: 1 },
    { x: 1, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 0 }
);
assert.ok(Math.abs(frameGraph.stitches[1].x) < 0.000001);
assert.ok(Math.abs(frameGraph.stitches[1].y - 1) < 0.000001);
assert.ok(Math.abs(frameGraph.stitches[2].x - 1) < 0.000001);
assert.ok(Math.abs(frameGraph.stitches[2].y) < 0.000001);

const vertexById = new Map(
    ear.vertices.map(vertex => [vertex.id, vertex])
);
const edgeUseCounts = new Map();
ear.triangles.forEach(triangle => {
    for (let index = 0; index < triangle.length; index++) {
        const a = triangle[index];
        const b = triangle[(index + 1) % triangle.length];
        const key = [a, b].sort((left, right) => left - right).join(":");
        edgeUseCounts.set(key, (edgeUseCounts.get(key) || 0) + 1);
    }

    const [a, b, c] = triangle.map(id => vertexById.get(id));
    const ab = {
        x: b.x - a.x,
        y: b.y - a.y,
        z: b.z - a.z
    };
    const ac = {
        x: c.x - a.x,
        y: c.y - a.y,
        z: c.z - a.z
    };
    const area = Math.hypot(
        ab.y * ac.z - ab.z * ac.y,
        ab.z * ac.x - ab.x * ac.z,
        ab.x * ac.y - ab.y * ac.x
    );
    assert.ok(area > 0.0001, "Ear panel must not contain degenerate faces");
});
assert.ok(
    [...edgeUseCounts.values()].some(count => count === 1),
    "Ear must remain an open surface"
);
ear.vertices.forEach(vertex => {
    assert.deepEqual(
        { x: vertex.x, y: vertex.y, z: vertex.z },
        earResult.initialPositions.get(vertex.id),
        "Open ear panels must not receive volume stuffing inflation"
    );
});

assert.equal(
    head.rounds.find(round => round.round === 7).stitchIds.length,
    32
);
const tree = new AssemblyTreeBuilder().build(
    parts.map(part => part.graph)
);
assert.deepEqual(
    tree.children.map(child => child.attachment),
    ["ear:a", "ear:b"]
);

const assembled = new Assembler().assemble(
    tree,
    parts.map(part => part.graph)
);
assert.equal(
    assembled.stitches.length,
    head.stitches.length + ear.stitches.length * 2
);
assert.equal(
    assembled.triangles.length,
    head.triangles.length + ear.triangles.length * 2
);
const parentAttachments =
    new AttachmentNormalBuilder().build(head);
for (const attachmentId of ["ear:a", "ear:b"]) {
    const center = parentAttachments.find(
        attachment => attachment.id === attachmentId
    ).center;
    const colocatedVertices = assembled.vertices.filter(
        vertex =>
            Math.hypot(
                vertex.x - center.x,
                vertex.y - center.y,
                vertex.z - center.z
            ) < 0.00001
    );
    assert.ok(
        colocatedVertices.length >= 2,
        `${attachmentId} must attach the ear's start stitch to the head`
    );
}

const indexedPatterns = JSON.parse(
    fs.readFileSync(
        path.join(__dirname, "..", "index", "index.json"),
        "utf8"
    )
);
assert.ok(indexedPatterns.includes(patternFile));

console.log("Chain ear tests passed");
