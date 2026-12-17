class PartMountInfoBuilder {
    build( graph ) {
        if ( !graph.mount ) {
            return null;
        }

        if (graph.mount.anchor === "start") {
            return this.buildStartMountInfo(graph);
        }

        const mountRound = this.findMountRound( graph );
        const mountCenter = this.getRoundCenter( graph, mountRound );

        const oppositeRound = this.getOppositeRound( graph, mountRound );
        const oppositeCenter = this.getRoundCenter( graph, oppositeRound );

        const axis = this.getAxis( mountCenter, oppositeCenter );

        return {
            mountRound: mountRound.round,
            mountCenter,
            oppositeRound: oppositeRound.round,
            oppositeCenter,
            axis
        };
    }

    buildStartMountInfo(graph) {
        const firstRound = graph.rounds.find(round => round.round > 0);
        const stitch = firstRound &&
            graph.stitches.find(
                item => item.id === firstRound.stitchIds[0]
            );
        if (!stitch) {
            throw new Error(
                "@mount start requires a first crochet stitch"
            );
        }

        const stitchById = new Map(
            graph.stitches.map(item => [item.id, item])
        );
        const normal = { x: 0, y: 0, z: 0 };
        (graph.triangles || []).forEach(triangle => {
            if (!triangle.includes(stitch.id)) {
                return;
            }

            const [a, b, c] = triangle.map(id => stitchById.get(id));
            if (!a || !b || !c) {
                throw new Error(
                    "Start-stitch mount references a missing triangle vertex"
                );
            }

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
            normal.x += ab.y * ac.z - ab.z * ac.y;
            normal.y += ab.z * ac.x - ab.x * ac.z;
            normal.z += ab.x * ac.y - ab.y * ac.x;
        });

        const length = Math.sqrt(
            normal.x * normal.x +
            normal.y * normal.y +
            normal.z * normal.z
        );
        if (length < 0.000001) {
            throw new Error(
                "Cannot determine a surface normal at the start stitch"
            );
        }

        const axis = {
            x: normal.x / length,
            y: normal.y / length,
            z: normal.z / length
        };
        const tipStitches = graph.stitches.filter(
            item => item.chainSide === "tip"
        );
        if (tipStitches.length === 0) {
            throw new Error(
                "@mount start requires a multi-stitch chain tip"
            );
        }

        const tipCenter = tipStitches.reduce(
            (center, item) => ({
                x: center.x + item.x / tipStitches.length,
                y: center.y + item.y / tipStitches.length,
                z: center.z + item.z / tipStitches.length
            }),
            { x: 0, y: 0, z: 0 }
        );
        const tipDirection = {
            x: tipCenter.x - stitch.x,
            y: tipCenter.y - stitch.y,
            z: tipCenter.z - stitch.z
        };
        const projection =
            tipDirection.x * axis.x +
            tipDirection.y * axis.y +
            tipDirection.z * axis.z;
        const upAxis = {
            x: tipDirection.x - axis.x * projection,
            y: tipDirection.y - axis.y * projection,
            z: tipDirection.z - axis.z * projection
        };
        const upLength = Math.sqrt(
            upAxis.x * upAxis.x +
            upAxis.y * upAxis.y +
            upAxis.z * upAxis.z
        );
        if (upLength < 0.000001) {
            throw new Error(
                "Cannot determine the chain panel direction from its start stitch"
            );
        }

        return {
            mountRound: stitch.round,
            mountCenter: {
                x: stitch.x,
                y: stitch.y,
                z: stitch.z
            },
            oppositeRound: stitch.round,
            oppositeCenter: {
                x: stitch.x,
                y: stitch.y,
                z: stitch.z
            },
            axis,
            upAxis: {
                x: upAxis.x / upLength,
                y: upAxis.y / upLength,
                z: upAxis.z / upLength
            }
        };
    }

    findMountRound( graph ) {
        return graph.rounds.find( round => round.round === graph.mount.round );
    }

    getOppositeRound( graph, mountRound ) {
        const crochetRounds = graph.rounds.filter(
            round => round.round > 0
        );
        const firstRound = crochetRounds[0];
        const lastRound = crochetRounds[ crochetRounds.length - 1 ];

        if ( mountRound.round === firstRound.round ) {
            return lastRound;
        }

        return firstRound;
    }

    getRoundCenter( graph, round ) {
        const stitchMap = new Map();
        graph.stitches.forEach(
            stitch => {
                stitchMap.set(
                    stitch.id,
                    stitch
                );
            }
        );

        let x = 0;
        let y = 0;
        let z = 0;

        round.stitchIds.forEach(
            stitchId => {
                const stitch = stitchMap.get( stitchId );

                x += stitch.x;
                y += stitch.y;
                z += stitch.z;
            }
        );

        return {
            x: x / round.stitchIds.length,
            y: y / round.stitchIds.length,
            z: z / round.stitchIds.length
        };
    }

    getAxis( mountCenter, oppositeCenter ) {
        const x = oppositeCenter.x - mountCenter.x;
        const y = oppositeCenter.y - mountCenter.y;
        const z = oppositeCenter.z - mountCenter.z;

        const length = Math.sqrt( x*x + y*y + z*z );

        return {
            x: x / length,
            y: y / length,
            z: z / length
        };
    }
}

window.PartMountInfoBuilder = PartMountInfoBuilder;