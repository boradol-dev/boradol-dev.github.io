class AttachmentNormalBuilder {
    build(graph) {
        const partCenter = this.getPartCenter( graph );
        const anchors = [];

        for ( const attachment of graph.attachments ) {
            const center = this.getAttachmentCenter( graph, attachment );
            const normal = this.getNormal( partCenter, center );

            anchors.push({
                id: attachment.id,
                stitchIds: attachment.stitchIds,
                center,
                normal
            });
        }

        return anchors;
    }

    getPartCenter(graph) {
        let x = 0;
        let y = 0;
        let z = 0;

        for ( const stitch of graph.stitches ) {
            x += stitch.x;
            y += stitch.y;
            z += stitch.z;
        }

        return {
            x: x / graph.stitches.length,
            y: y / graph.stitches.length,
            z: z / graph.stitches.length
        };
    }

    getAttachmentCenter( graph, attachment ) {
        const stitches = graph.stitches.filter(
                stitch => attachment.stitchIds.includes( stitch.id )
            );

        let x = 0;
        let y = 0;
        let z = 0;

        stitches.forEach( stitch => {
                x += stitch.x;
                y += stitch.y;
                z += stitch.z;
            }
        );

        return {
            x: x / stitches.length,
            y: y / stitches.length,
            z: z / stitches.length
        };
    }

    getNormal( partCenter, attachmentCenter ) {
        const x = attachmentCenter.x - partCenter.x;
        const y = attachmentCenter.y - partCenter.y;
        const z = attachmentCenter.z - partCenter.z;

        const len = Math.sqrt( x*x+y*y+z*z );

        return {
            x: x / len,
            y: y / len,
            z: z / len
        };
    }
}