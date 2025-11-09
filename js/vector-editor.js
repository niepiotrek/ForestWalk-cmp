class VectorEditor {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.elements = [];
        this.selectedElement = null;
        this.currentTool = 'select';
        this.isDrawing = false;
        this.currentElement = null;
        this.editMode = false;
        this.selectedPoint = null;
        
        this.setupCanvasEvents();
        this.setupToolEvents();
    }
    
    setupCanvasEvents() {
        this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this));
        this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this));
        this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this));
        this.canvas.addEventListener('dblclick', this.handleDoubleClick.bind(this));
    }
    
    setupToolEvents() {
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                this.currentTool = e.target.dataset.tool;
                this.editMode = false;
            });
        });
    }
    
    handleMouseDown(e) {
        const pos = this.getMousePos(e);
        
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
                this.startDrawingCurve(pos);
                break;
            case 'edit':
                this.startEditing(pos);
                break;
        }
    }
    
    handleMouseMove(e) {
        const pos = this.getMousePos(e);
        
        if (this.isDrawing && this.currentElement) {
            switch (this.currentElement.type) {
                case 'rectangle':
                    this.currentElement.width = pos.x - this.currentElement.x;
                    this.currentElement.height = pos.y - this.currentElement.y;
                    break;
                case 'line':
                    this.currentElement.points[1] = pos;
                    break;
                case 'curve':
                    if (this.currentElement.points.length === 2) {
                        this.currentElement.points.push(pos);
                    } else if (this.currentElement.points.length === 3) {
                        this.currentElement.points[2] = pos;
                    }
                    break;
            }
            this.draw();
        }
        
        if (this.editMode && this.selectedPoint) {
            this.selectedPoint.x = pos.x;
            this.selectedPoint.y = pos.y;
            this.draw();
        }
    }
    
    handleMouseUp(e) {
        const pos = this.getMousePos(e);
        
        if (this.isDrawing) {
            switch (this.currentElement.type) {
                case 'rectangle':
                case 'line':
                    this.finishDrawing();
                    break;
                case 'curve':
                    if (this.currentElement.points.length === 3) {
                        this.finishDrawing();
                    }
                    break;
            }
        }
        
        if (this.editMode && this.selectedPoint) {
            this.selectedPoint = null;
        }
    }
    
    handleDoubleClick(e) {
        if (this.currentTool === 'polygon' && this.currentElement) {
            this.finishDrawing();
        }
    }
    
    // Rysowanie prostokąta
    startDrawingRectangle(pos) {
        this.currentElement = {
            id: 'elem_' + Date.now(),
            type: 'rectangle',
            x: pos.x,
            y: pos.y,
            width: 0,
            height: 0,
            stroke: '#63b3ed',
            fill: 'rgba(99, 179, 237, 0.2)'
        };
        this.isDrawing = true;
    }
    
    // Rysowanie linii
    startDrawingLine(pos) {
        this.currentElement = {
            id: 'elem_' + Date.now(),
            type: 'line',
            points: [pos, {x: pos.x, y: pos.y}],
            stroke: '#48bb78',
            strokeWidth: 2
        };
        this.isDrawing = true;
    }
    
    // Rysowanie poligonu
    handlePolygonClick(pos) {
        if (!this.currentElement) {
            this.currentElement = {
                id: 'elem_' + Date.now(),
                type: 'polygon',
                points: [pos],
                stroke: '#ed8936',
                fill: 'rgba(237, 137, 54, 0.2)',
                closed: false
            };
            this.isDrawing = true;
        } else {
            this.currentElement.points.push(pos);
        }
        this.draw();
    }
    
    // Rysowanie krzywej Béziera
    startDrawingCurve(pos) {
        this.currentElement = {
            id: 'elem_' + Date.now(),
            type: 'curve',
            points: [pos, {x: pos.x, y: pos.y}],
            stroke: '#9f7aea',
            strokeWidth: 2
        };
        this.isDrawing = true;
    }
    
    // Edycja punktów
    startEditing(pos) {
        this.selectedPoint = this.findPointAtPos(pos);
        if (this.selectedPoint) {
            this.editMode = true;
        } else {
            this.handleSelect(pos);
        }
    }
    
    findPointAtPos(pos, threshold = 5) {
        for (const element of this.elements) {
            if (element.points) {
                for (const point of element.points) {
                    const dist = Math.sqrt((point.x - pos.x) ** 2 + (point.y - pos.y) ** 2);
                    if (dist < threshold) {
                        return point;
                    }
                }
            }
        }
        return null;
    }
    
    handleSelect(pos) {
        this.selectedElement = this.findElementAtPos(pos);
        this.draw();
    }
    
    findElementAtPos(pos) {
        for (let i = this.elements.length - 1; i >= 0; i--) {
            const element = this.elements[i];
            if (this.isPointInElement(pos, element)) {
                return element;
            }
        }
        return null;
    }
    
    isPointInElement(pos, element) {
        switch (element.type) {
            case 'rectangle':
                return pos.x >= element.x && pos.x <= element.x + element.width &&
                       pos.y >= element.y && pos.y <= element.y + element.height;
            case 'line':
            case 'curve':
                // Uproszczone sprawdzenie - czy punkt jest blisko linii
                return this.isPointNearLine(pos, element.points, 5);
            case 'polygon':
                return this.isPointInPolygon(pos, element.points);
        }
        return false;
    }
    
    isPointNearLine(pos, points, threshold) {
        for (let i = 0; i < points.length - 1; i++) {
            const A = points[i];
            const B = points[i + 1];
            const distance = this.pointToLineDistance(pos, A, B);
            if (distance < threshold) return true;
        }
        return false;
    }
    
    pointToLineDistance(P, A, B) {
        const numerator = Math.abs(
            (B.y - A.y) * P.x - (B.x - A.x) * P.y + B.x * A.y - B.y * A.x
        );
        const denominator = Math.sqrt((B.y - A.y) ** 2 + (B.x - A.x) ** 2);
        return numerator / denominator;
    }
    
    isPointInPolygon(point, polygon) {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x, yi = polygon[i].y;
            const xj = polygon[j].x, yj = polygon[j].y;
            
            const intersect = ((yi > point.y) !== (yj > point.y)) &&
                (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }
    
    finishDrawing() {
        if (this.currentElement) {
            this.elements.push(this.currentElement);
            this.currentElement = null;
            this.isDrawing = false;
            this.draw();
        }
    }
    
    draw() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        // Rysowanie wszystkich elementów
        this.elements.forEach(element => {
            this.drawElement(element);
        });
        
        // Rysowanie aktualnie tworzonego elementu
        if (this.currentElement) {
            this.drawElement(this.currentElement);
        }
        
        // Podświetlenie zaznaczonego elementu
        if (this.selectedElement) {
            this.drawElement(this.selectedElement, true);
        }
        
        // Rysowanie punktów edycji
        if (this.editMode && this.selectedElement && this.selectedElement.points) {
            this.drawEditPoints(this.selectedElement.points);
        }
    }
    
    drawElement(element, isSelected = false) {
        this.ctx.strokeStyle = isSelected ? '#f56565' : element.stroke;
        this.ctx.lineWidth = isSelected ? 3 : (element.strokeWidth || 2);
        this.ctx.fillStyle = element.fill || 'transparent';
        
        switch (element.type) {
            case 'rectangle':
                this.ctx.beginPath();
                this.ctx.rect(element.x, element.y, element.width, element.height);
                this.ctx.fill();
                this.ctx.stroke();
                break;
                
            case 'line':
                this.ctx.beginPath();
                this.ctx.moveTo(element.points[0].x, element.points[0].y);
                this.ctx.lineTo(element.points[1].x, element.points[1].y);
                this.ctx.stroke();
                break;
                
            case 'polygon':
                this.ctx.beginPath();
                this.ctx.moveTo(element.points[0].x, element.points[0].y);
                for (let i = 1; i < element.points.length; i++) {
                    this.ctx.lineTo(element.points[i].x, element.points[i].y);
                }
                if (element.closed) {
                    this.ctx.closePath();
                }
                this.ctx.fill();
                this.ctx.stroke();
                break;
                
            case 'curve':
                this.ctx.beginPath();
                this.ctx.moveTo(element.points[0].x, element.points[0].y);
                if (element.points.length === 3) {
                    this.ctx.quadraticCurveTo(
                        element.points[1].x, element.points[1].y,
                        element.points[2].x, element.points[2].y
                    );
                } else {
                    this.ctx.lineTo(element.points[1].x, element.points[1].y);
                }
                this.ctx.stroke();
                break;
        }
    }
    
    drawEditPoints(points) {
        points.forEach(point => {
            this.ctx.fillStyle = '#f56565';
            this.ctx.beginPath();
            this.ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
            this.ctx.fill();
        });
    }
    
    getMousePos(e) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
    }
    
    // Eksport do SVG
    exportToSVG() {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', this.canvas.width);
        svg.setAttribute('height', this.canvas.height);
        svg.setAttribute('viewBox', `0 0 ${this.canvas.width} ${this.canvas.height}`);
        
        this.elements.forEach(element => {
            const svgElement = this.createElementToSVG(element);
            if (svgElement) {
                svg.appendChild(svgElement);
            }
        });
        
        const serializer = new XMLSerializer();
        const svgString = serializer.serializeToString(svg);
        
        return svgString;
    }
    
    createElementToSVG(element) {
        switch (element.type) {
            case 'rectangle':
                const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                rect.setAttribute('x', element.x);
                rect.setAttribute('y', element.y);
                rect.setAttribute('width', element.width);
                rect.setAttribute('height', element.height);
                rect.setAttribute('stroke', element.stroke);
                rect.setAttribute('fill', element.fill || 'none');
                return rect;
                
            case 'line':
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                line.setAttribute('x1', element.points[0].x);
                line.setAttribute('y1', element.points[0].y);
                line.setAttribute('x2', element.points[1].x);
                line.setAttribute('y2', element.points[1].y);
                line.setAttribute('stroke', element.stroke);
                return line;
                
            case 'polygon':
                const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
                const points = element.points.map(p => `${p.x},${p.y}`).join(' ');
                polygon.setAttribute('points', points);
                polygon.setAttribute('stroke', element.stroke);
                polygon.setAttribute('fill', element.fill || 'none');
                return polygon;
                
            case 'curve':
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                let d = `M ${element.points[0].x} ${element.points[0].y} `;
                if (element.points.length === 3) {
                    d += `Q ${element.points[1].x} ${element.points[1].y} ${element.points[2].x} ${element.points[2].y}`;
                } else {
                    d += `L ${element.points[1].x} ${element.points[1].y}`;
                }
                path.setAttribute('d', d);
                path.setAttribute('stroke', element.stroke);
                path.setAttribute('fill', 'none');
                return path;
        }
        return null;
    }
    
    // Import z SVG
    importFromSVG(svgString) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgString, 'image/svg+xml');
        const svgElements = doc.querySelectorAll('rect, line, polygon, path');
        
        this.elements = [];
        
        svgElements.forEach(svgElem => {
            const element = this.svgToElement(svgElem);
            if (element) {
                this.elements.push(element);
            }
        });
        
        this.draw();
    }
    
    svgToElement(svgElem) {
        switch (svgElem.tagName) {
            case 'rect':
                return {
                    type: 'rectangle',
                    x: parseFloat(svgElem.getAttribute('x')),
                    y: parseFloat(svgElem.getAttribute('y')),
                    width: parseFloat(svgElem.getAttribute('width')),
                    height: parseFloat(svgElem.getAttribute('height')),
                    stroke: svgElem.getAttribute('stroke') || '#63b3ed',
                    fill: svgElem.getAttribute('fill') || 'rgba(99, 179, 237, 0.2)'
                };
            // ... podobnie dla innych typów
        }
        return null;
    }
}