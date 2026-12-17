const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

global.window = global;

for (const file of [
    "AmiTokenizer.js",
    "AmiParser.js",
    "StitchGraphBuilder.js",
    "StitchGeometryBuilder.js",
    "StitchStuffingInflator.js"
]) {
    require(`../${file}`);
}

vm.runInThisContext(
    fs.readFileSync(
        require.resolve("../TopologyMeshBuilder.js"),
        "utf8"
    ) + "\nglobal.TopologyMeshBuilder = TopologyMeshBuilder;"
);

const dataDirectory = path.join(__dirname, "..", "data");
const patternFile = fs.readdirSync(dataDirectory).find(file => {
    if (!file.endsWith(".json")) {
        return false;
    }

    const content = JSON.parse(
        fs.readFileSync(path.join(dataDirectory, file), "utf8")
    ).content;
    return file.endsWith("-head.json") &&
        content.startsWith("head\n") &&
        content.includes("+[eye.png:a]") &&
        content.includes("+[eye.png:b]");
});
assert.ok(patternFile, "Expected a head pattern with paired eye markers");

const pattern = JSON.parse(
    fs.readFileSync(path.join(dataDirectory, patternFile), "utf8")
);

function buildInflatedHead(disableCheekPressure = false) {
    const document = new AmiParser().parse(
        new AmiTokenizer().tokenize(pattern.content)
    );
    const graph = new StitchGraphBuilder().build(document);
    new StitchGeometryBuilder().build(graph);
    const roundCounts = new Map(
        graph.rounds.map(round => [round.round, round.stitchIds.length])
    );
    const mesh = new TopologyMeshBuilder().build(graph);
    const initialCenter = mesh.vertices.reduce(
        (center, vertex) => ({
            x: center.x + vertex.x / mesh.vertices.length,
            z: center.z + vertex.z / mesh.vertices.length
        }),
        { x: 0, z: 0 }
    );
    const inflator = new StitchStuffingInflator();

    if (disableCheekPressure) {
        inflator.createCheekPressureWeights = mesh =>
            new Array(mesh.vertices.length).fill(0);
    }

    inflator.build(mesh);

    return { mesh, roundCounts, initialCenter };
}

function getCheekDescendantIds(mesh) {
    const stitchById = new Map(
        mesh.stitches.map(stitch => [stitch.id, stitch])
    );
    const eyeAttachments = mesh.attachments.filter(
        attachment =>
            attachment.type === "eye.png" &&
            ["a", "b"].includes(attachment.tag)
    );
    assert.equal(eyeAttachments.length, 2);

    const latestEyeRound = Math.max(
        ...eyeAttachments.flatMap(attachment =>
            attachment.stitchIds.map(id => stitchById.get(id).round)
        )
    );
    const targetRound = latestEyeRound + 2;
    const childrenByParent = new Map();
    mesh.parentEdges.forEach(edge => {
        if (!childrenByParent.has(edge.from)) {
            childrenByParent.set(edge.from, []);
        }
        childrenByParent.get(edge.from).push(edge.to);
    });

    const descendantsByEye = new Map();
    for (const attachment of eyeAttachments) {
        const descendants = new Set();
        for (const startId of attachment.stitchIds) {
            const pending = [startId];
            const visited = new Set(pending);

            while (pending.length > 0) {
                const id = pending.pop();
                for (const childId of childrenByParent.get(id) || []) {
                    if (visited.has(childId)) {
                        continue;
                    }
                    visited.add(childId);
                    const child = stitchById.get(childId);
                    if (child.round === targetRound) {
                        descendants.add(childId);
                    } else if (child.round < targetRound) {
                        pending.push(childId);
                    }
                }
            }
        }
        descendantsByEye.set(attachment.tag, [...descendants]);
    }

    return descendantsByEye;
}

function meanRadialDistance(result, stitchIds) {
    const verticesById = new Map(
        result.mesh.vertices.map(vertex => [vertex.id, vertex])
    );

    return stitchIds.reduce((sum, id) => {
        const vertex = verticesById.get(id);
        return sum + Math.hypot(
            vertex.x - result.initialCenter.x,
            vertex.z - result.initialCenter.z
        ) / stitchIds.length;
    }, 0);
}

const shaped = buildInflatedHead();
const baseline = buildInflatedHead(true);
assert.equal(shaped.roundCounts.get(7), 32);
assert.equal(shaped.roundCounts.get(8), 32);
assert.equal(shaped.roundCounts.get(10), 24);

const cheekDescendantsByEye = getCheekDescendantIds(shaped.mesh);
for (const tag of ["a", "b"]) {
    const cheekDescendantIds = cheekDescendantsByEye.get(tag);
    assert.ok(cheekDescendantIds.length > 0);
    assert.ok(
        meanRadialDistance(shaped, cheekDescendantIds) -
            meanRadialDistance(baseline, cheekDescendantIds) > 2,
        `Eye ${tag} descendant cheek stitches should inflate more than the baseline`
    );
}

console.log("Cheek inflation tests passed");
