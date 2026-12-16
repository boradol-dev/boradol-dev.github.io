class PartMountInfoBuilder {
    build( graph ) {
        if ( !graph.mount ) {
            return null;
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