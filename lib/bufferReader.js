module.exports = class BufferReader {
  constructor(envelopeReader, options) {
    options = options || {};
    this.envelopeReader = envelopeReader;
    this.maxSpan = options.maxSpan || 100000; // 100k
    this.maxLength = options.maxLength || 10000000; // 10mb
    this.queueWait = options.queueWait || 5;
    this.scheduled = undefined;
    this.queue = [];
  }

  async read(offset, length) {
    if (!this.scheduled) {
      this.scheduled = true;
      setTimeout( () => {
        this.scheduled = false;
        this.processQueue();
      },this.queueWait);
    }

    return new Promise( (resolve, reject) => {
      this.queue.push({offset,length,resolve,reject});
    });
  }

  async processQueue() {
    this._processQueue(this.queue);
    this.queue = [];
  }

  // start: number
  // finish: number
  async _readBuffer(start, finish) {
    return await this.envelopeReader.readFn(start, finish - start);
  }

  // queue: Array<BufferReaderQueueRow>
  async _readEnvelopeIntoBuffers(queue) {
    if (!queue.length) {
      return;
    }

    const lastElement = queue[queue.length-1];
    const start = queue[0].offset;
    const finish = lastElement.offset + lastElement.length;
    const buffer = await this.envelopeReader.readFn(start, finish - start);
    
    while (queue.length) {
      const row = queue.shift();
      if (row == undefined) { continue }
      if (row.offset < start || (row.offset + row.length) < start) {
        return row.reject("Invalid offset or length");
      }
      row.resolve(buffer.slice(row.offset - start, row.offset + row.length - start));
    }
  }

  // prev: BufferReaderQueueRow
  // d: BufferReaderQueueRow
  _shouldLoadQueue(prev, d) {
    return !prev || (d.offset - (prev.offset + prev.length)) < this.maxSpan
  }

  // d: BufferReaderQueueRow
  // start: number
  _shouldReadQueue(d, start) {
    return (d.offset + d.length) - start > this.maxLength
  }

  // queue: Array<BufferReaderQueueRow>
  // previous: BufferReaderQueueRow
  // current: BufferReaderQueueRow
  async _processQueueRow(queue, previous, current) {
    // NOTE: There are three branches:
    //       1. We only load the queue
    //       2. We load, read, and flush the queue
    //       2. We read and preload the queue
    const shouldLoadQueue = this._shouldLoadQueue(previous, current);
    const shouldReadQueue = queue.length > 0 ? this._shouldReadQueue(current, queue[0].offset) : false;

    if (shouldLoadQueue && shouldReadQueue) {
      queue.push(current);
      await this._readEnvelopeIntoBuffers(queue);
    } else if (shouldLoadQueue) {
      queue.push(current);
    } else {
      await this._readEnvelopeIntoBuffers(queue);

      // The library author preloads the queue here (assumably) in case we
      // read and flush the queue before loading
      queue.push(current);
    }
  }

  // queue: Array<BufferReaderQueueRow>
  async _processQueue(queue) {
    if (!queue.length) return;
    queue.sort( (a,b) => a.offset - b.offset);

    var subqueue = [];

    queue.forEach(async (d,i) => {
      await this._processQueueRow(subqueue, queue[i-1], d);

      // if (shouldLoadQueue) {
      //   subqueue.push(d);
      // }
      // if (shouldFlushQueue) {
      //   this.readSubqueue(subqueue);
      //   subqueue = []
      // }
      // if (!shouldLoadQueue) {
      //   subqueue = [d];
      // }
      
      // I think the line below assumes that the offset and length are
      // sequential with respect to the buffer
      // if (!prev || (d.offset - (prev.offset + prev.length)) < this.maxSpan) {
      //   subqueue.push(d);
      //   if ( (d.offset + d.length) - subqueue[0].offset > this.maxLength) {
      //     this.readSubqueue(subqueue);
      //     subqueue = [];
      //   }
      // } else {
      //   this.readSubqueue(subqueue);
      //   subqueue = [d];
      // }
    });

    // Flush the queue in case there are remaining items
    await this._readEnvelopeIntoBuffers(subqueue);
  }
};
