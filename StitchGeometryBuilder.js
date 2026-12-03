class StitchGeometryBuilder {
    build(graph) {
        const rounds = this.groupByRound( graph.stitches );
        const roundNumbers = Array.from( rounds.keys() ).sort( (a, b) => a - b );
        const LAYER_HEIGHT = 20;

        roundNumbers.forEach( ( roundNumber, layerIndex ) => {
                const stitches = rounds.get( roundNumber );
                this.layoutRound(
                    stitches,
                    layerIndex,
                    LAYER_HEIGHT
                );
            }
        );

        this.positionConstraintNodes( graph );

        return graph;
    }

    groupByRound( stitches ) {
        const rounds = new Map();

        for ( const stitch of stitches ) {
            if ( !rounds.has( stitch.round ) ) {
                rounds.set( stitch.round, [] );
            }

            rounds.get( stitch.round ).push( stitch );
        }

        return rounds;
    }

    layoutRound( stitches, layerIndex, layerHeight ) {
        const count = stitches.length;
        const scale = 20;
        const radius = ( count / (Math.PI * 2) ) * scale;

        for ( let i = 0; i < count; i++ ) {
            const stitch = stitches[i];
            const angle = (Math.PI * 2 * i) / count;

            stitch.x = Math.cos( angle ) * radius;
            stitch.z = Math.sin( angle ) * radius;
            stitch.y = -( layerIndex * layerHeight );
        }
    }

    positionConstraintNodes( graph ) {
        if ( !graph.constraintNodes || graph.constraintNodes.length === 0 ) {
            return;
        }

        graph.constraintNodes.forEach(
            node => { 
                const center = this.getRoundCenter( graph, node.round );

                if ( !center ) {
                    return;
                }

                node.x = center.x;
                node.y = center.y;
                node.z = center.z;
            }
        );
    }

    getRoundCenter( graph, roundNumber ) {
        const round = graph.rounds.find(
                round => round.round === roundNumber
            );

        if ( !round ) {
            return null;
        }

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

                if ( !stitch ) {
                    return;
                }

                x += stitch.x;
                y += stitch.y;
                z += stitch.z;
            }
        );

        const count = round.stitchIds.length;

        if ( count === 0 ) {
            return null;
        }

        return {
            x: x / count,
            y: y / count,
            z: z / count
        };
    }
}

window.StitchGeometryBuilder = StitchGeometryBuilder;