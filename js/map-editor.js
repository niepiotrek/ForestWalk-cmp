class MapEditor {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.zones = [];
        this.currentZone = null;
        this.isDrawing = false;
        this.mapImage = null;
        this.currentElement = null;
        this.editMode = false;
        this.selectedElement = null;
        this.selectedPoint = null;

        this.setupCanvasEvents();
    }

    setupCanvasEvents() {
        this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this));
        this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this));
        this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this));
    }

    loadMapImage(imageUrl) {
        this.mapImage = new Image();
        this.mapImage.onload = () => {
            this.draw();
        };
        this.mapImage.src = imageUrl;
    }

    startDrawingZone() {
        this.isDrawing = true;
        this.currentZone = {
            id: 'zone_' + Date.now(),
            name: 'Nowa strefa',
            bounds: { min_x: 0, max_x: 0, min_y: 0, max_y: 0 },
            direction_ranges: [],
            startX: 0,
            startY: 0
        };
        this.canvas.style.cursor = 'crosshair';
    }

    handleMouseDown(e) {
        const pos = this.getMousePos(e);

        if (this.editMode && this.selectedElement) {
            this.selectedPoint = this.findPointAtPos(pos);
            return;
        }

        switch (this.currentTool) {
            case 'select':
                this.handleSelect(pos);
                break;
            case 'rectangle':
                this.startDrawingRectangle(pos);
                break;
            case 'line':
                this.startDrawingLine(pos);
                break;
            case 'polygon':
                this.handlePolygonClick(pos);
                break;
            case 'curve':
                if (this.currentElement && this.currentElement.type === 'curve') {
                    this.handleCurveClick(pos);
                } else {
                    this.startDrawingCurve(pos);
                }
                break;
            case 'edit':
                this.startEditing(pos);
                break;
        }
    }


    handleMouseMove(e) {
        const pos = this.getMousePos(e);

        if (this.editMode && this.selectedPoint) {
            this.selectedPoint.point.x = pos.x;
            this.selectedPoint.point.y = pos.y;
            this.draw();
            return;
        }
        if (!this.isDrawing || !this.currentZone.startX) return;

        const rect = this.canvas.getBoundingClientRect();
        const currentX = e.clientX - rect.left;
        const currentY = e.clientY - rect.top;

        // Tymczasowe rysowanie prostokąta
        this.draw();
        this.ctx.strokeStyle = '#63b3ed';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(
            this.currentZone.startX,
            this.currentZone.startY,
            currentX - this.currentZone.startX,
            currentY - this.currentZone.startY
        );
    }

    handleMouseUp(e) {
        if (!this.isDrawing) return;

        const rect = this.canvas.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;

        // Ustalenie granic strefy
        this.currentZone.bounds = {
            min_x: Math.min(this.currentZone.startX, endX),
            max_x: Math.max(this.currentZone.startX, endX),
            min_y: Math.min(this.currentZone.startY, endY),
            max_y: Math.max(this.currentZone.startY, endY)
        };

        this.zones.push(this.currentZone);
        this.isDrawing = false;
        this.currentZone = null;
        this.canvas.style.cursor = 'default';
        this.draw();

        // Pokazanie panelu właściwości
        this.showZoneProperties(this.zones[this.zones.length - 1]);
    }
    startDrawingCurve(pos) {
        this.currentElement = {
            type: 'curve',
            points: [pos, pos, pos], // [start, control, end]
            currentStage: 1, // 1: control point, 2: end point
            stroke: '#9f7aea'
        };
        this.isDrawing = true;
    }

    handleCurveClick(pos) {
        if (!this.currentElement) return;

        if (this.currentElement.currentStage === 1) {
            // Ustaw punkt kontrolny i przejdź do końca
            this.currentElement.points[1] = pos;
            this.currentElement.currentStage = 2;
        } else {
            // Ustaw punkt końcowy i zakończ
            this.currentElement.points[2] = pos;
            this.finishDrawing();
        }
    }

    // Punkty edycji
    startEditing(pos) {
        // Najpierw znajdź element
        this.selectedElement = this.findElementAtPos(pos);
        if (!this.selectedElement) return;

        // Potem znajdź punkt do edycji
        this.selectedPoint = this.findPointAtPos(pos);
        this.editMode = true;
    }

    findPointAtPos(pos, threshold = 8) {
        if (!this.selectedElement || !this.selectedElement.points) return null;

        for (let i = 0; i < this.selectedElement.points.length; i++) {
            const point = this.selectedElement.points[i];
            const dist = Math.sqrt(Math.pow(point.x - pos.x, 2) + Math.pow(point.y - pos.y, 2));
            if (dist < threshold) {
                return { point, index: i };
            }
        }
        return null;
    }

    // Rysowanie punktów edycji
    drawEditPoints() {
        if (!this.selectedElement || !this.selectedElement.points) return;

        this.selectedElement.points.forEach((point, index) => {
            this.ctx.fillStyle = index === 1 ? '#ed8936' : '#f56565'; // control point na pomarańczowo
            this.ctx.beginPath();
            this.ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.strokeStyle = '#fff';
            this.ctx.lineWidth = 2;
            this.ctx.stroke();
        });
    }
    draw() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // Rysowanie mapy tła
        if (this.mapImage) {
            this.ctx.drawImage(this.mapImage, 0, 0, this.canvas.width, this.canvas.height);
        }

        // Rysowanie wszystkich stref
        this.zones.forEach(zone => {
            this.drawZone(zone, zone === this.selectedElement);
        });

        // Rysowanie aktualnie tworzonego elementu
        if (this.currentElement) {
            this.drawZone(this.currentElement, false);
        }

        // Rysowanie punktów edycji
        if (this.editMode && this.selectedElement) {
            this.drawEditPoints();
        }
    }
    drawZone(zone, isSelected = false) {
        this.ctx.strokeStyle = isSelected ? '#f56565' : (zone.stroke || '#48bb78');
        this.ctx.lineWidth = isSelected ? 3 : 2;
        this.ctx.fillStyle = zone.fill || 'rgba(72, 187, 120, 0.1)';

        switch (zone.type) {
            case 'rectangle':
                this.ctx.fillRect(zone.x, zone.y, zone.width, zone.height);
                this.ctx.strokeRect(zone.x, zone.y, zone.width, zone.height);
                break;

            case 'line':
                this.ctx.beginPath();
                this.ctx.moveTo(zone.x1, zone.y1);
                this.ctx.lineTo(zone.x2, zone.y2);
                this.ctx.stroke();
                break;

            case 'curve':
                this.ctx.beginPath();
                this.ctx.moveTo(zone.points[0].x, zone.points[0].y);
                this.ctx.quadraticCurveTo(
                    zone.points[1].x, zone.points[1].y,
                    zone.points[2].x, zone.points[2].y
                );
                this.ctx.stroke();
                break;
        }

        // Nazwa strefy
        if (zone.name) {
            this.ctx.fillStyle = isSelected ? '#f56565' : '#48bb78';
            this.ctx.fillText(zone.name, zone.bounds.min_x, zone.bounds.min_y - 5);
        }
    }

    showZoneProperties(zone) {
        document.getElementById('zone-properties').classList.remove('hidden');
        document.getElementById('zone-name').value = zone.name;
        document.getElementById('zone-name').focus();

        // Tutaj później dodamy edycję kierunków
    }

    getAudioZones() {
        return this.zones;
    }

    exportForSampler() {
        return {
            audio_zones: this.zones.map(zone => ({
                id: zone.id,
                bounds: zone.bounds,
                direction_ranges: zone.direction_ranges
            }))
        };
    }

}