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
        require("node:fs").readFileSync(
            require.resolve(`../${file}`),
            "utf8"
        ) + `\nglobal.${className} = ${className};`
    );
}

const projectData = JSON.parse(
    fs.readFileSync(
        path.join(__dirname, "..", "data", "cat-single-file.json"),
        "utf8"
    )
);
const project = new AmiParser().parse(
    new AmiTokenizer().tokenize(projectData.content)
);
assert.equal(project.part, "cat-single-file");
assert.deepEqual(
    project.projectParts.map(part => part.part),
    ["head-oval", "body-leg", "ear", "arm"]
);
assert.throws(
    () => new AmiParser().parse(
        new AmiTokenizer().tokenize([
            "incomplete",
            "@part head",
            "R1: MR 6 = 6",
            "R2: SC 6 +[ear:a] = 6",
            "@endpart"
        ].join("\n"))
    ),
    /references missing @part 'ear'/
);

const dataDirectory = path.join(__dirname, "..", "data");
const foxPatternFile = fs.readdirSync(dataDirectory).find(file =>
    file.endsWith(".json") &&
    fs.readFileSync(path.join(dataDirectory, file), "utf8")
        .includes("@part fox-tail")
);
assert.ok(foxPatternFile);
const foxPattern = JSON.parse(
    fs.readFileSync(path.join(dataDirectory, foxPatternFile), "utf8")
);
const foxProject = new AmiParser().parse(
    new AmiTokenizer().tokenize(foxPattern.content)
);
const foxTailDocument = foxProject.projectParts.find(
    part => part.part === "fox-tail"
);
const foxTailGraph = new StitchGraphBuilder().build(foxTailDocument);
new StitchGeometryBuilder().build(foxTailGraph);
const foxTailMount = new PartMountInfoBuilder().build(foxTailGraph);
assert.equal(foxTailMount.mountRound, 1);
assert.equal(
    foxTailMount.oppositeRound,
    foxTailGraph.rounds[foxTailGraph.rounds.length - 1].round
);
assert.notEqual(foxTailMount.oppositeRound, 0);

const graphs = project.projectParts.map(partDocument => {
    const graph = new StitchGraphBuilder().build(partDocument);
    new StitchGeometryBuilder().build(graph);
    if (graph.joinFoundation?.integratedLegs) {
        const stitchesById = new Map(
            graph.stitches.map(stitch => [stitch.id, stitch])
        );
        for (const edge of graph.parentEdges) {
            const child = stitchesById.get(edge.to);
            if (
                edge.type !== "JLEG" ||
                !["left", "right"].includes(child.joinSegment)
            ) {
                continue;
            }

            const parent = stitchesById.get(edge.from);
            assert.ok(Math.abs(parent.x - child.x) < 0.001);
            assert.ok(Math.abs(parent.z - child.z) < 0.001);
        }
    }

    const mesh = new TopologyMeshBuilder().build(graph);
    return new StitchStuffingInflator().build(mesh);
});

const bodyGraph = graphs.find(graph => graph.part === "body-leg");
const headGraph = graphs.find(graph => graph.part === "head-oval");
const ringPerimeter = (graph, roundNumber) => {
    const round = graph.rounds.find(item => item.round === roundNumber);
    const stitchMap = new Map(
        graph.stitches.map(stitch => [stitch.id, stitch])
    );
    const points = round.stitchIds.map(id => stitchMap.get(id));

    return points.reduce((perimeter, point, index) => {
        const next = points[(index + 1) % points.length];
        return perimeter + Math.hypot(
            next.x - point.x,
            next.y - point.y,
            next.z - point.z
        );
    }, 0);
};
const headClosingPerimeter = ringPerimeter(headGraph, 11);
const bodyMountPerimeter =
    ringPerimeter(bodyGraph, bodyGraph.mount.round);
assert.ok(
    Math.abs(bodyMountPerimeter / headClosingPerimeter - 1) < 0.05,
    "The body mount ring should match the head closing ring size"
);
const bodyVerticesById = new Map(
    bodyGraph.vertices.map(vertex => [vertex.id, vertex])
);
const legRoundSpans = bodyGraph.rounds
    .map(round => {
        const legVertices = round.stitchIds
            .map(id => bodyGraph.stitches.find(stitch => stitch.id === id))
            .filter(stitch => stitch?.legBranch === "a")
            .map(stitch => bodyVerticesById.get(stitch.id));
        if (legVertices.length === 0) {
            return 0;
        }

        const xValues = legVertices.map(vertex => vertex.x);
        const zValues = legVertices.map(vertex => vertex.z);
        return Math.max(
            Math.max(...xValues) - Math.min(...xValues),
            Math.max(...zValues) - Math.min(...zValues)
        );
    });
assert.ok(
    Math.max(...legRoundSpans) <= 12 * 20 / Math.PI * 1.7,
    "Stuffing should not expand the joined-leg rings excessively"
);
assert.equal(
    bodyGraph.stitches.filter(stitch => stitch.type === "JLEG").length,
    30
);
assert.equal(bodyGraph.mount.round, 17);
const bodyR1 = bodyGraph.rounds.find(
    round => round.round === bodyGraph.joinFoundation.bodyRound
);
const bodyR1Ids = new Set(bodyR1.stitchIds);
const bodyFoundationIds = new Set(
    bodyGraph.stitches
        .filter(
            stitch =>
                stitch.joinFoundationBase ||
                stitch.joinFoundationAnchor
        )
        .map(stitch => stitch.id)
);
const bodyFoundationFaces = bodyGraph.triangles.filter(
    triangle =>
        triangle.some(id => bodyFoundationIds.has(id)) &&
        triangle.every(
            id =>
                bodyFoundationIds.has(id) ||
                bodyR1Ids.has(id)
        )
);
assert.equal(bodyFoundationFaces.length, 62);
assert.equal(
    bodyGraph.attachments.filter(item => item.id.startsWith("arm:")).length,
    2
);
assert.equal(
    bodyGraph.attachments.some(item => item.id.startsWith("leg:")),
    false
);

const tree = new AssemblyTreeBuilder().build(graphs);
assert.equal(tree.part, "head-oval");
assert.equal(
    tree.children.filter(child => child.part === "ear").length,
    2
);
const bodyNode = tree.children.find(child => child.part === "body-leg");
assert.ok(bodyNode);
assert.equal(
    bodyNode.children.filter(child => child.part === "arm").length,
    2
);

const assembled = new Assembler().assemble(tree, graphs);
assert.ok(assembled.stitches.length > 0);
assert.ok(assembled.triangles.length > 0);

console.log("Single-file part project test passed");
