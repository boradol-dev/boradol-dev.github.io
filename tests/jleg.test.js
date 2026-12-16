const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

global.window = global;

require("../AmiTokenizer.js");
require("../AmiParser.js");
require("../StitchGraphBuilder.js");
require("../StitchGeometryBuilder.js");
require("../AssemblyTreeBuilder.js");
require("../StitchStuffingInflator.js");
vm.runInThisContext(
    fs.readFileSync(require.resolve("../TopologyMeshBuilder.js"), "utf8") +
    "\nglobal.TopologyMeshBuilder = TopologyMeshBuilder;"
);

const source = [
    "body",
    "@join leg:a=12 leg:b=12 ch=3",
    "R1: JLEG = 30",
    "R2: sc 30 = 30",
    "R3: sc 30 = 30"
].join("\n");
const tokenizer = new AmiTokenizer();
const parser = new AmiParser();
const document = parser.parse(tokenizer.tokenize(source));
const graph = new StitchGraphBuilder().build(document);

assert.equal(graph.rounds[0].stitchIds.length, 30);
assert.equal(graph.roundEdges.length, 114);
assert.equal(
    graph.roundEdges.find(edge => edge.from === graph.rounds[0].stitchIds[29]).to,
    graph.rounds[0].stitchIds[0]
);
assert.equal(graph.joinFoundation.anchors.left.length, 12);
assert.equal(graph.joinFoundation.anchors.chain.length, 3);
assert.equal(graph.joinFoundation.anchors.right.length, 12);
assert.ok(graph.roundEdges.some(
    edge =>
        edge.from === graph.joinFoundation.anchors.left[11] &&
        edge.to === graph.joinFoundation.anchors.left[0]
));
assert.ok(graph.parentEdges.some(
    edge =>
        edge.from === graph.joinFoundation.anchors.left[0] &&
        edge.to === graph.joinFoundation.anchors.chain[0]
));
assert.ok(graph.parentEdges.some(
    edge =>
        edge.from === graph.joinFoundation.anchors.chain[2] &&
        edge.to === graph.joinFoundation.anchors.right[0]
));
const foundationAnchorIds = new Set([
    ...graph.joinFoundation.anchors.left,
    ...graph.joinFoundation.anchors.chain,
    ...graph.joinFoundation.anchors.right
]);
assert.equal(
    graph.parentEdges.filter(
        edge =>
            foundationAnchorIds.has(edge.from) &&
            foundationAnchorIds.has(edge.to)
    ).length,
    4
);
assert.equal(
    graph.parentEdges.filter(
        edge =>
            edge.from === graph.joinFoundation.anchors.chain[1] &&
            edge.type === "JLEG"
    ).length,
    2
);
assert.equal(
    graph.attachments.find(item => item.id === "leg:a").stitchIds.length,
    12
);
assert.equal(
    graph.attachments.find(item => item.id === "leg:b").stitchIds.length,
    12
);
const assemblyTree = new AssemblyTreeBuilder().build([
    graph,
    { part: "leg", attachments: [] }
]);
assert.equal(assemblyTree.children.length, 2);

new StitchGeometryBuilder().build(graph);
const leftStitches = graph.stitches.filter(
    stitch => stitch.joinSegment === "left"
);
const rightStitches = graph.stitches.filter(
    stitch => stitch.joinSegment === "right"
);
const leftCenter = leftStitches.reduce(
    (sum, stitch) => sum + stitch.x,
    0
) / leftStitches.length;
const rightCenter = rightStitches.reduce(
    (sum, stitch) => sum + stitch.x,
    0
) / rightStitches.length;
assert.ok(leftCenter < 0);
assert.ok(rightCenter > 0);
assert.equal(graph.joinFoundation.chainAnchors.length, 3);
assert.ok(graph.stitches
    .filter(stitch => stitch.joinFoundationAnchor)
    .every(stitch => stitch.fixed));
const stitchById = new Map(
    graph.stitches.map(stitch => [stitch.id, stitch])
);
assert.ok(graph.rounds[0].stitchIds
    .map(id => stitchById.get(id))
    .every(stitch => !stitch.fixed && stitch.inflationWeight === undefined));
const chainAnchorIds = new Set(graph.joinFoundation.anchors.chain);
for (const edge of graph.parentEdges) {
    if (edge.type !== "JLEG" || !chainAnchorIds.has(edge.from)) {
        continue;
    }

    assert.ok(
        Math.abs(
            stitchById.get(edge.from).x -
            stitchById.get(edge.to).x
        ) < 0.001
    );
}

const mesh = new TopologyMeshBuilder().build(graph);
assert.ok(mesh.triangles.length > 0);
const vertexIndexById = new Map(
    mesh.vertices.map((vertex, index) => [vertex.id, index])
);
const vertexWeights =
    new StitchStuffingInflator().createVertexWeights(
        mesh,
        vertexIndexById
    );
assert.ok(graph.rounds[0].stitchIds
    .map(id => vertexWeights[vertexIndexById.get(id)])
    .every(weight => weight === 1));
const vertexIds = new Set(mesh.vertices.map(vertex => vertex.id));
for (const triangle of mesh.triangles) {
    assert.equal(triangle.length, 3);
    assert.ok(triangle.every(id => vertexIds.has(id)));
}
const firstRoundIds = new Set(graph.rounds[0].stitchIds);
const foundationFaces = mesh.triangles.filter(
    triangle =>
        triangle.some(id => foundationAnchorIds.has(id)) &&
        triangle.some(id => firstRoundIds.has(id))
);
assert.equal(foundationFaces.length, 60);
assert.equal(
    new Set(
        foundationFaces
            .flat()
            .filter(id => firstRoundIds.has(id))
    ).size,
    30
);
const foundationPatchFaces = mesh.triangles.filter(
    triangle =>
        triangle.some(id => foundationAnchorIds.has(id)) &&
        triangle.every(
            id =>
                foundationAnchorIds.has(id) ||
                firstRoundIds.has(id)
        )
);
assert.equal(foundationPatchFaces.length, 62);
const patchEdgeCounts = new Map();
for (const triangle of foundationPatchFaces) {
    for (let index = 0; index < triangle.length; index++) {
        const from = triangle[index];
        const to = triangle[(index + 1) % triangle.length];
        const key = `${Math.min(from, to)}:${Math.max(from, to)}`;
        patchEdgeCounts.set(
            key,
            (patchEdgeCounts.get(key) || 0) + 1
        );
    }
}
const boundaryAdjacency = new Map();
for (const [key, count] of patchEdgeCounts) {
    if (count !== 1) {
        continue;
    }

    const [from, to] = key.split(":").map(Number);
    if (!boundaryAdjacency.has(from)) {
        boundaryAdjacency.set(from, new Set());
    }
    if (!boundaryAdjacency.has(to)) {
        boundaryAdjacency.set(to, new Set());
    }
    boundaryAdjacency.get(from).add(to);
    boundaryAdjacency.get(to).add(from);
}
const boundaryComponents = [];
const visitedBoundary = new Set();
for (const id of boundaryAdjacency.keys()) {
    if (visitedBoundary.has(id)) {
        continue;
    }

    const component = [];
    const pending = [id];
    visitedBoundary.add(id);
    while (pending.length > 0) {
        const current = pending.pop();
        component.push(current);
        for (const neighbor of boundaryAdjacency.get(current)) {
            if (!visitedBoundary.has(neighbor)) {
                visitedBoundary.add(neighbor);
                pending.push(neighbor);
            }
        }
    }
    boundaryComponents.push(component.length);
}
assert.deepEqual(
    boundaryComponents.sort((a, b) => a - b),
    [12, 12, 30]
);

const originalPositions = new Map(
    graph.stitches
        .filter(stitch => stitch.type === "JLEG")
        .map(stitch => [
            stitch.id,
            { x: stitch.x, y: stitch.y, z: stitch.z }
        ])
);
const inflator = new StitchStuffingInflator();
inflator.build(mesh);
const positionById = new Map(
    mesh.vertices.map(vertex => [vertex.id, vertex])
);
const stitchConnectionEdges = new Map();
for (const edge of [...graph.parentEdges, ...graph.roundEdges]) {
    if (edge.from === edge.to) {
        continue;
    }

    const key = [edge.from, edge.to].sort((a, b) => a - b).join(":");
    stitchConnectionEdges.set(key, [edge.from, edge.to]);
}
const boundedStitchConnections = [...stitchConnectionEdges.values()].filter(
    ([from, to]) =>
        vertexWeights[vertexIndexById.get(from)] +
        vertexWeights[vertexIndexById.get(to)] > 0
);
const connectionLengths = boundedStitchConnections.map(
    ([from, to]) => {
        const a = positionById.get(from);
        const b = positionById.get(to);
        return Math.hypot(
            b.x - a.x,
            b.y - a.y,
            b.z - a.z
        );
    }
);
assert.ok(connectionLengths.every(
    length => length >= 9.99 && length <= 15.01
));
const stitchConnectionKeys = new Set(stitchConnectionEdges.keys());
const unconstrainedDiagonalLengths = [];
for (const triangle of mesh.triangles) {
    for (let index = 0; index < triangle.length; index++) {
        const from = triangle[index];
        const to = triangle[(index + 1) % triangle.length];
        const key = [from, to].sort((a, b) => a - b).join(":");
        if (stitchConnectionKeys.has(key)) {
            continue;
        }

        const a = positionById.get(from);
        const b = positionById.get(to);
        unconstrainedDiagonalLengths.push(
            Math.hypot(
                b.x - a.x,
                b.y - a.y,
                b.z - a.z
            )
        );
    }
}
assert.ok(unconstrainedDiagonalLengths.some(length => length > 20.01));
const frontBridge = graph.stitches.filter(
    stitch => stitch.joinSegment === "bridgeFront"
);
const backBridge = graph.stitches.filter(
    stitch => stitch.joinSegment === "bridgeBack"
);
const joinedRoundStitches = graph.stitches.filter(
    stitch => stitch.type === "JLEG"
);
const movedJoinedRoundStitches = joinedRoundStitches.filter(stitch => {
    const original = originalPositions.get(stitch.id);
    return Math.hypot(
        stitch.x - original.x,
        stitch.y - original.y,
        stitch.z - original.z
    ) > 0.01;
});
assert.ok(movedJoinedRoundStitches.length > 0);
assert.ok(Math.max(...frontBridge.map(stitch => stitch.z)) < -12);
assert.ok(Math.min(...backBridge.map(stitch => stitch.z)) > 12);
const leftCenterAfterStuffing = leftStitches.reduce(
    (sum, stitch) => sum + stitch.x,
    0
) / leftStitches.length;
const rightCenterAfterStuffing = rightStitches.reduce(
    (sum, stitch) => sum + stitch.x,
    0
) / rightStitches.length;
assert.ok(rightCenterAfterStuffing - leftCenterAfterStuffing > 100);
assert.ok(
    Math.max(...frontBridge.map(stitch => stitch.x)) -
    Math.min(...frontBridge.map(stitch => stitch.x)) < 40.1
);

assert.throws(
    () => parser.parse(tokenizer.tokenize([
        "body",
        "@join leg:a=12 leg:b=12 ch=3",
        "R1: JLEG = 29"
    ].join("\n"))),
    /JLEG = 30/
);

assert.throws(
    () => parser.parse(tokenizer.tokenize(
        "body\nR1: JLEG = 30"
    )),
    /requires an @join declaration/
);

console.log("JLEG tests passed");
