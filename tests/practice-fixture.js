'use strict';

module.exports={
  id:'test-bank',name:'Test bank',
  questions:[[1],[2],[0,1,2],[0,2,3]].map((correct,i)=>({
    id:'sample-'+i,stem:'Q'+i,options:['A','B','C','D'],correct,
    multiple:correct.length>1,explanation:'E'+i
  }))
};
