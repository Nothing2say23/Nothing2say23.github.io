/**
 * created by lvfan
 * 2018-09-04
 */


(function drawBg() {
    window.requestAnimationFrame = window.requestAnimationFrame || window.mozRequestAnimationFrame ||
        window.webkitRequestAnimationFrame || window.msRequestAnimationFrame;
    const starDensity = 0.216;
    const speedCoeff = 0.05;
    let width;
    let height;
    let starCount;
    /* no-unused-vars */
    // let circleRadius;
    // let circleCenter;
    let first = true;
    let giantColor = '0,240,255';
    let starColor = '255,46,151';
    let cometColor = '123,47,247';
    const canva = document.getElementById('universe');
    let stars = [];
    let universe;
    let pixelBlocks = [];
    const pixelBlockCount = 10;
    windowResizeHandler();
    window.addEventListener('resize', windowResizeHandler, false);

    function windowResizeHandler() {
        width = window.innerWidth;
        height = window.innerHeight;
        starCount = width * starDensity;
        // circleRadius = (width > height ? height / 2 : width / 2);
        // circleCenter = {
        //   x: width / 2,
        //   y: height / 2
        // };
        canva.setAttribute('width', width);
        canva.setAttribute('height', height);
    }

    createUniverse();

    function createUniverse() {
        universe = canva.getContext('2d');
        for (let i = 0; i < starCount; i++) {
            stars[i] = new Star();
            stars[i].reset();
        }
        for (let i = 0; i < pixelBlockCount; i++) {
            pixelBlocks[i] = new PixelBlock();
            pixelBlocks[i].reset();
        }
        draw();
    }

    function draw() {
        universe.clearRect(0, 0, width, height);
        let starsLength = stars.length;
        for (let i = 0; i < starsLength; i++) {
            let star = stars[i];
            star.move();
            star.fadeIn();
            star.fadeOut();
            star.draw();
        }
        let blocksLength = pixelBlocks.length;
        for (let i = 0; i < blocksLength; i++) {
            pixelBlocks[i].draw();
        }
        window.requestAnimationFrame(draw);
    }

    function Star() {
        this.reset = function () {
            this.giant = getProbability(3);
            this.comet = this.giant || first ? false : getProbability(10);
            this.x = getRandInterval(0, width - 10);
            this.y = getRandInterval(0, height);
            this.r = getRandInterval(1.1, 2.6);
            this.dx = getRandInterval(speedCoeff, 6 * speedCoeff) + (this.comet + 1 - 1) * speedCoeff * getRandInterval(50, 120) + speedCoeff * 2;
            this.dy = -getRandInterval(speedCoeff, 6 * speedCoeff) - (this.comet + 1 - 1) * speedCoeff * getRandInterval(50, 120);
            this.fadingOut = null;
            this.fadingIn = true;
            this.opacity = 0;
            this.opacityTresh = getRandInterval(0.2, 1 - (this.comet + 1 - 1) * 0.4);
            this.do = getRandInterval(0.0005, 0.002) + (this.comet + 1 - 1) * 0.001;
        };
        this.fadeIn = function () {
            if (this.fadingIn) {
                this.fadingIn = !(this.opacity > this.opacityTresh);
                this.opacity += this.do;
            }
        };
        this.fadeOut = function () {
            if (this.fadingOut) {
                this.fadingOut = !(this.opacity < 0);
                this.opacity -= this.do / 2;
                if (this.x > width || this.y < 0) {
                    this.fadingOut = false;
                    this.reset();
                }
            }
        };
        this.draw = function () {
            universe.beginPath();
            if (this.giant) {
                universe.fillStyle = 'rgba(' + giantColor + ',' + this.opacity + ')';
                universe.fillRect(this.x, this.y, 4, 4);
            } else if (this.comet) {
                universe.fillStyle = 'rgba(' + cometColor + ',' + this.opacity + ')';
                universe.fillRect(this.x, this.y, 3, 3);
                // comet tail
                for (let i = 0; i < 30; i++) {
                    universe.fillStyle = 'rgba(' + cometColor + ',' + (this.opacity - (this.opacity / 20) * i) + ')';
                    universe.rect(this.x - this.dx / 4 * i, this.y - this.dy / 4 * i - 2, 2, 2);
                    universe.fill();
                }
            } else {
                universe.fillStyle = 'rgba(' + starColor + ',' + this.opacity + ')';
                universe.rect(this.x, this.y, this.r, this.r);
            }
            universe.closePath();
            universe.fill();
        };
        this.move = function () {
            this.x += this.dx;
            this.y += this.dy;
            if (this.fadingOut === false) {
                this.reset();
            }
            if (this.x > width - (width / 4) || this.y < 0) {
                this.fadingOut = true;
            }
        };
        (function () {
            setTimeout(function () {
                first = false;
            }, 50);
        })();
    }

    function PixelBlock() {
        this.reset = function () {
            this.x = getRandInterval(0, width - 12);
            this.y = getRandInterval(0, height - 12);
            this.size = Math.floor(getRandInterval(2, 6));
            const palette = [giantColor, starColor, cometColor];
            this.color = palette[Math.floor(Math.random() * palette.length)];
            this.opacity = 0;
            this.target = getRandInterval(0.25, 0.7);
            this.blinkSpeed = getRandInterval(0.005, 0.02);
            this.fadingIn = true;
        };
        this.draw = function () {
            if (this.fadingIn) {
                this.opacity += this.blinkSpeed;
                if (this.opacity >= this.target) {
                    this.fadingIn = false;
                }
            } else {
                this.opacity -= this.blinkSpeed;
                if (this.opacity <= 0) {
                    this.opacity = 0;
                    this.reset();
                }
            }
            universe.fillStyle = 'rgba(' + this.color + ',' + this.opacity + ')';
            universe.fillRect(this.x, this.y, this.size, this.size);
        };
    }

    function getProbability(percents) {
        return ((Math.floor(Math.random() * 1000) + 1) < percents * 10);
    }

    function getRandInterval(min, max) {
        return (Math.random() * (max - min) + min);
    }
}());