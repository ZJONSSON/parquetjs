var chai =  require("chai");
var sinon = require("sinon");
var BufferReader = require("../../lib/bufferReader");

var expect = chai.expect;

describe.only("bufferReader", () => {
  let reader;

  beforeEach(() => {
    const mockEnvelopeReader = sinon.fake();
    reader = new BufferReader(mockEnvelopeReader, {});
  })
  describe("#read", async () => {
    describe("given that reader is scheduled", () => {
      it("adds an item to the queue", () => {
        const offset = 1;
        const length = 2;
        reader.read(offset, length);
        expect(reader.queue.length).to.eql(1);
      })
    })
  })

  describe("#_readEnvelopeIntoBuffers", () => {
    it("should resolve all items in the queue", async () => {
      const mockResolve = sinon.spy();
      const mockResolve2 = sinon.spy();
      reader.envelopeReader = {readFn: sinon.fake.returns("buffer")}

      const queue = [{
        offset: 0,
        length: 1,
        resolve: mockResolve,
      }, {
        offset: 1,
        length: 4,
        resolve: mockResolve2,
      }];

      expect(queue.length).to.eql(2)
      await reader._readEnvelopeIntoBuffers(queue);

      sinon.assert.calledWith(mockResolve, "b")
      sinon.assert.calledWith(mockResolve2, "uffe")
      expect(queue.length).to.eql(0)
    })

    it("should not try to resolve a promise with an invalid offset", async () => {
      const mockResolve = sinon.spy();
      const mockStartResolve = sinon.spy();
      const mockReject = sinon.spy();
      reader.envelopeReader = {readFn: sinon.fake.returns("buffer")}

      const queue = [{
        offset: 2,
        length: 1,
        resolve: mockStartResolve,
        reject: mockReject,
      }, {
        offset: 0,
        length: 1,
        resolve: mockResolve,
        reject: mockReject,
      }];

      expect(queue.length).to.eql(2)
      await reader._readEnvelopeIntoBuffers(queue);

      sinon.assert.calledOnce(mockReject);
      sinon.assert.notCalled(mockResolve);
      expect(queue.length).to.eql(0)
    })

    it("should not try to resolve a promise with an invalid offset and length", async () => {
      const mockResolve = sinon.spy();
      const mockStartResolve = sinon.spy();
      const mockReject = sinon.spy();
      reader.envelopeReader = {readFn: sinon.fake.returns("buffer")}

      const queue = [{
        offset: 2,
        length: 1,
        resolve: mockStartResolve,
        reject: mockReject,
      }, {
        offset: 0,
        length: 1,
        resolve: mockResolve,
        reject: mockReject,
      }];

      expect(queue.length).to.eql(2)
      await reader._readEnvelopeIntoBuffers(queue);

      sinon.assert.calledOnce(mockReject);
      sinon.assert.notCalled(mockResolve);
      expect(queue.length).to.eql(0)
    })
  })

  describe("#_processQueueRow", () => {
    it("should enqueue an item", async () => {
      const queue = [{}];
      sinon.spy(queue, "push");
      reader._shouldLoadQueue = sinon.replace(reader, "_shouldLoadQueue", sinon.fake.returns(true));
      reader._shouldReadQueue = sinon.replace(reader, "_shouldReadQueue", sinon.fake.returns(false));

      const previous = {id: 1};
      const current = {id: 2};
      await reader._processQueueRow(queue, previous, current);

      expect(reader._shouldLoadQueue.callCount).to.eql(1);
      expect(queue.push.getCall(0)).to.not.be.null;
      expect(queue.push.getCall(0).args[0]).to.eql(current);
    })

    it("should enqueue an item when the queue is empty", async () => {
      const queue = [];
      sinon.spy(queue, "push");
      reader._shouldLoadQueue = sinon.replace(reader, "_shouldLoadQueue", sinon.fake.returns(true));

      const previous = {id: 1};
      const current = {id: 2};
      await reader._processQueueRow(queue, previous, current);

      expect(reader._shouldLoadQueue.callCount).to.eql(1);
      expect(queue.push.getCall(0)).to.not.be.null;
      expect(queue.push.getCall(0).args[0]).to.eql(current);
    })

    it("should enqueue and then read the queue", async () => {
      const queue = [{}];
      sinon.spy(queue, "push");
      reader._shouldLoadQueue = sinon.replace(reader, "_shouldLoadQueue", sinon.fake.returns(true));
      reader._shouldReadQueue = sinon.replace(reader, "_shouldReadQueue", sinon.fake.returns(true));
      reader._readEnvelopeIntoBuffers = sinon.replace(reader, "_readEnvelopeIntoBuffers", sinon.fake());

      const previous = {id: 1};
      const current = {id: 2};
      await reader._processQueueRow(queue, previous, current);

      expect(queue.push.getCall(0)).to.not.be.null;
      expect(queue.push.getCall(0).args[0]).to.eql(current);
      expect(reader._readEnvelopeIntoBuffers.callCount).to.eql(1);
    })

    it("should read and and then preload the queue", async () => {
      const queue = [{}];
      sinon.spy(queue, "push");
      reader._shouldLoadQueue = sinon.replace(reader, "_shouldLoadQueue", sinon.fake.returns(false));
      reader._shouldReadQueue = sinon.replace(reader, "_shouldReadQueue", sinon.fake.returns(false));
      reader._readEnvelopeIntoBuffers = sinon.replace(reader, "_readEnvelopeIntoBuffers", sinon.fake());

      const previous = {id: 1};
      const current = {id: 2};
      await reader._processQueueRow(queue, previous, current);

      expect(queue.push.getCall(0)).to.not.be.null;
      expect(queue.push.getCall(0).args[0]).to.eql(current);
      expect(reader._readEnvelopeIntoBuffers.callCount).to.eql(1);
    })
  })

  describe("#_shouldLoadQueue", () => {
    it("should be true for an empty queue", () => {
      expect(reader._shouldLoadQueue(null, {})).to.be.true;
    })

    it("should be true for an item whose offset combined with the previous offset is less than the maxSpan", () => {
      reader.maxSpan = 10
      const previous = {
        offset: 0,
        length: 10
      }
      const current = {
        offset: 19,
        length:10
      }

      expect(reader._shouldLoadQueue(previous, current)).to.be.true;
    })

    it("should be false for an item whose offset is greater than the maxSpan", () => {
      reader.maxSpan = 10
      const previous = {
        offset: 0,
        length: 10
      }
      const current = {
        offset: 20,
        length:10
      }

      expect(reader._shouldLoadQueue(previous, current)).to.be.false;
    })
  })

  describe("#_shouldReadQueue", () => {
    it("should be true for an item whose offset is greater than the reader's maxLength", () => {
      reader.maxLength = 10;
      const current = {
        offset: 20,
        length:10
      }
      expect(reader._shouldReadQueue(current, 0)).to.be.true;
    })

    it("should be false for an item whose offset is less than the reader's maxLength", () => {
      reader.maxLength = 10;
      const current = {
        offset: 5,
        length:4
      }
      expect(reader._shouldReadQueue(current, 0)).to.be.false;
    })
  });
})
